// 실시간 "누가 무엇을 선택 중인가" — Supabase Presence 레이어
//
// 이건 board_items의 영속 동기화(postgres_changes)와 **완전히 별개인 채널**이다.
// 선택 상태는 접속 중에만 유효한 휘발성 정보라 DB에 저장하지 않는다. presence를 쓰면
// 접속이 끊길 때 leave가 자동으로 발생해, 그 사람이 잡고 있던 선택(소프트 락)도 같이 풀린다
// — "이탈한 사람이 요소를 영영 잠그는" 문제를 따로 처리할 필요가 없다.
//
// 채널을 분리한 이유: postgres_changes 채널은 마운트 즉시 만들어지는데 presence는
// userId(=presence key)가 필요하고 그건 auth가 풀린 뒤에야 안다. 같은 채널에 얹으면
// userId를 기다리려고 영속 동기화 구독까지 다시 만들어야 한다.
import { useEffect, useRef, useState } from 'react';
import { supabase } from '@/lib/supabase';

// 참가자 색. 0번은 브랜드 그린 — userId 해시로 안정 배정하므로 같은 사람은 늘 같은 색이다
const PRESENCE_COLORS = ['#7ED957', '#F5A3C7', '#5AB8FF', '#FFB84D', '#B98CFF', '#FF6B6B'];

// 끊겼을 때 재구독까지 기다리는 시간(ms) — 영속 동기화 채널과 같은 값을 쓴다
const PRESENCE_RECONNECT_MS = 2000;

export type PresencePeer = {
  userId: string;
  displayName: string;
  color: string;
};

// presence로 실어 나르는 상태. 공유하는 정보는 "누가 어떤 요소를 선택 중인가" 딱 하나다.
// selectedItemId는 반드시 board_items의 행 id(itemId)여야 한다 — 로컬 tempId는 기기마다 달라서
// 남의 화면에서 어떤 요소인지 찾을 수 없다
type PresenceState = {
  userId: string;
  displayName: string;
  color: string;
  selectedItemId: string | null;
  selectedAt: number | null;
};

// userId를 팔레트 인덱스로. 문자열 해시라 기기·세션이 달라도 같은 사람은 같은 색이 나온다
export function colorForUser(userId: string): string {
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) | 0;
  }
  return PRESENCE_COLORS[Math.abs(hash) % PRESENCE_COLORS.length];
}

// 표시 이름 — profiles에 이름 컬럼이 없고, RLS(profiles_select_own)상 남의 프로필은 읽지도 못한다.
// presence는 각자가 자기 이름을 실어 보내는 구조라 이메일 앞부분이면 충분하다
export function displayNameFromEmail(email: string | null | undefined): string {
  const local = (email ?? '').split('@')[0].trim();
  return local.length > 0 ? local : '익명';
}

// 같은 요소를 두 사람이 거의 동시에 집었을 때 누가 이겼는지.
// 먼저 집은 사람이 이기고, 시각이 같으면 userId 문자열이 작은 쪽이 이긴다(양쪽이 같은 답을 내야 하므로)
function winsOver(a: { selectedAt: number; userId: string }, b: { selectedAt: number; userId: string }): boolean {
  if (a.selectedAt !== b.selectedAt) return a.selectedAt < b.selectedAt;
  return a.userId < b.userId;
}

/**
 * 보드 참가자들의 선택 상태를 구독하고, 내 선택을 방송한다.
 *
 * 돌려주는 Map은 **"내가 건드리면 안 되는 요소"**만 담는다 (itemId → 그 요소를 잡고 있는 사람).
 * 경쟁에서 내가 이긴 요소는 들어있지 않으므로, 호출부는 이 맵 하나로 세 가지를 전부 처리할 수 있다:
 *   · 소프트 락  — has(itemId)면 선택하지 않는다
 *   · 레이스 패배 — 내 선택이 이 맵에 들어오면 내가 진 것이라 선택을 놓는다
 *   · 오버레이   — 각 항목에 색 테두리 + 이름표를 그린다
 */
export function useBoardPresence(opts: {
  boardId: string;
  userId: string | null;
  displayName: string;
  selectedItemId: string | null;
  enabled: boolean;
}): Map<string, PresencePeer> {
  const { boardId, userId, displayName, selectedItemId, enabled } = opts;

  const [otherSelections, setOtherSelections] = useState<Map<string, PresencePeer>>(new Map());

  // 채널은 userId가 바뀔 때만 다시 만든다. 선택이 바뀔 때마다 재구독하면 안 되므로
  // 방송할 최신 값은 ref로 들고 있다가 track()에서 읽는다
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const stateRef = useRef<PresenceState | null>(null);

  // 선택한 "시각"은 그 선택이 유지되는 동안 고정이어야 한다 — track할 때마다 갱신하면
  // 재구독이나 리렌더 때문에 계속 늦어져서 레이스에서 부당하게 진다
  const selectedAtRef = useRef<number | null>(null);
  const prevSelectedRef = useRef<string | null>(null);
  if (prevSelectedRef.current !== selectedItemId) {
    prevSelectedRef.current = selectedItemId;
    selectedAtRef.current = selectedItemId ? Date.now() : null;
  }

  stateRef.current = userId
    ? {
        userId,
        displayName,
        color: colorForUser(userId),
        selectedItemId,
        selectedAt: selectedAtRef.current,
      }
    : null;

  // presence 스냅샷 → "내가 건드리면 안 되는 요소" 맵
  function rebuild(channel: ReturnType<typeof supabase.channel>, myUserId: string) {
    const raw = channel.presenceState<PresenceState>();
    // itemId별로 이긴 사람만 남긴다
    const winners = new Map<string, PresenceState>();
    for (const entries of Object.values(raw)) {
      for (const st of entries) {
        if (!st?.selectedItemId || st.selectedAt == null) continue;
        const cur = winners.get(st.selectedItemId);
        if (!cur || winsOver({ selectedAt: st.selectedAt, userId: st.userId }, { selectedAt: cur.selectedAt!, userId: cur.userId })) {
          winners.set(st.selectedItemId, st);
        }
      }
    }
    const next = new Map<string, PresencePeer>();
    for (const [itemId, st] of winners) {
      if (st.userId === myUserId) continue; // 내가 이긴 건 남의 선택이 아니다
      next.set(itemId, { userId: st.userId, displayName: st.displayName, color: st.color });
    }
    setOtherSelections(next);
  }

  useEffect(() => {
    if (!enabled || !userId) {
      setOtherSelections(new Map());
      return;
    }

    let cancelled = false;
    let channel: ReturnType<typeof supabase.channel> | null = null;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    function scheduleReconnect() {
      if (cancelled || reconnectTimer) return;
      reconnectTimer = setTimeout(() => {
        reconnectTimer = null;
        if (cancelled) return;
        if (channel) supabase.removeChannel(channel);
        connect();
      }, PRESENCE_RECONNECT_MS);
    }

    function connect() {
      // presence key = userId → 유저당 항목 1개. 재구독해도 같은 키를 덮어써서 유령 항목이 안 생긴다
      const ch = supabase.channel(`board-presence-${boardId}`, {
        config: { presence: { key: userId! } },
      });
      channel = ch;
      channelRef.current = ch;

      ch.on('presence', { event: 'sync' }, () => rebuild(ch, userId!))
        .on('presence', { event: 'join' }, () => rebuild(ch, userId!))
        .on('presence', { event: 'leave' }, () => rebuild(ch, userId!))
        .subscribe((status) => {
          console.log(`[presence] board-presence-${boardId}: ${status}`);
          if (status === 'SUBSCRIBED') {
            // 재구독 직후에도 지금 선택 상태를 다시 실어 보낸다 — 안 하면 끊긴 사이에 남들이
            // 내 항목을 leave로 지워버려서 내 선택이 아무에게도 안 보인다
            const st = stateRef.current;
            if (st) ch.track(st);
          } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
            scheduleReconnect();
          }
        });
    }

    connect();

    return () => {
      cancelled = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      channelRef.current = null;
      // removeChannel이 unsubscribe까지 하며 presence leave가 나간다 → 내가 잡고 있던 선택이 자동 해제
      if (channel) supabase.removeChannel(channel);
    };
  }, [boardId, userId, enabled]);

  // 내 선택이 바뀌면 방송만 갱신한다 (채널은 그대로)
  useEffect(() => {
    const ch = channelRef.current;
    const st = stateRef.current;
    if (!ch || !st) return;
    ch.track(st);
  }, [selectedItemId, displayName, userId]);

  return otherSelections;
}
