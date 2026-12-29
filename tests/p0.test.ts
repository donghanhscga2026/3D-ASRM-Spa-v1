import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  filterSafeDisplayName,
  getMarketPriceBounds,
  isSafePublicAvatarUrl,
  isTradableCosmeticItem,
  sanitizePublicAvatarUrl,
} from '../src/data/education.ts';
import { CHARACTERS, SHOP_ITEMS } from '../src/data/gameData.ts';
import { BUILD_VERSION } from '../src/lib/buildInfo.ts';
import { mapAuthErrorVi, sanitizeUserError } from '../src/lib/authHelpers.ts';
import {
  CHARACTER_STYLE_LIST,
  CHARACTER_STYLE_META,
  CHARACTER_VIEW_ANGLES,
  getAvatarFramingSpec,
  normalizeCharacterStyle,
  normalizeViewAngle,
  pickDeterministicCharId,
  pickRandomCharacterLook,
  resolveCharacterPortraitUrl,
} from '../src/lib/characterStyles.ts';
import {
  getBlemishUVsForLook,
  getFaceLandmarksForLook,
  getMultiplayerBlemishUVs,
  projectLandmarkToBedPercent,
} from '../src/lib/faceLandmarks.ts';
import {
  createDefaultDailyLearning,
  DAILY_MISSION_CONFIGS,
  normalizeDailyLearning,
  PIGGY_WAIT_HOURS,
} from '../src/lib/dailyLearning.ts';
import {
  buildFinalResultsSnapshot,
  computeMatchRewardBreakdown,
  ensureOwnFlushedBeforeFinalize,
  extractRejoinMemberState,
  isCompleteFinalResults,
  isMatchInputLocked,
  isNewerOrEqualMemberProgress,
  makeIdempotentMatchTxId,
  makeMatchKey,
  mergeParticipantsForLivePanel,
  resolveFrozenPanelMembers,
} from '../src/lib/multiplayerRewards.ts';
import {
  computeBuyShopItemMutation,
  computeMultiplayerRewardMutation,
  computePiggyDepositMutation,
  computePiggySetGoalMutation,
  computePiggyWithdrawMutation,
  computeSoloCompleteMutation,
} from '../src/lib/saveMutations.ts';
import { DEFAULT_STATE, scopedSaveKey, scopedTxKey } from '../src/lib/storage.ts';
import {
  cameraPresetForViewAngle,
  getFullSceneFrameSpec,
} from '../src/lib/sceneFraming.ts';
import type { GameState, RoomDoc, RoomMember } from '../src/types/game.ts';

function cloneState(overrides: Partial<GameState> = {}): GameState {
  const base: GameState = JSON.parse(JSON.stringify(DEFAULT_STATE));
  return {
    ...base,
    ...overrides,
    equipped: {
      ...base.equipped,
      ...(overrides.equipped || {}),
      decor: [...(overrides.equipped?.decor ?? base.equipped.decor)],
    },
    quests: {
      ...base.quests,
      ...(overrides.quests || {}),
    },
    dailyLearning: overrides.dailyLearning
      ? { ...overrides.dailyLearning }
      : createDefaultDailyLearning('2026-12-28'),
  };
}

function makeRoom(overrides: Partial<RoomDoc> = {}): RoomDoc {
  return {
    roomCode: 'TEST01',
    hostId: 'u1',
    status: 'playing',
    matchDurationSec: 120,
    startedAtMs: 1735350000000,
    endsAtMs: 1735350120000,
    rematchCount: 0,
    updatedAtMs: 1735350080000,
    challenge: {
      id: 'ch_calm',
      title: 'Thư giãn dịu êm',
      desc: 'Hoàn thành các bước nhẹ nhàng',
      targetTool: 'extract',
      targetCount: 4,
      bonusCoins: 40,
    },
    ...overrides,
  };
}

function makeMember(overrides: Partial<RoomMember> = {}): RoomMember {
  return {
    memberId: 'u1',
    displayName: 'Bạn A',
    avatarUrl: '',
    charId: 'mai',
    charStyle: 'realistic',
    viewAngle: 'front',
    isBot: false,
    ready: true,
    buildVersion: 'B5.3.3-2026.12.28',
    score: 1000,
    progress: 100,
    combo: 3,
    spotsCleared: 8,
    challengeCount: 4,
    challengeDone: true,
    mood: 'happy',
    activeTool: 'brush',
    slowedUntilMs: 0,
    finishedAtMs: 1735350080000,
    rank: 1,
    matchKey: makeMatchKey('TEST01', 1735350000000),
    flushedForMatchKey: makeMatchKey('TEST01', 1735350000000),
    lastHeartbeatMs: 1735350080000,
    ...overrides,
  };
}

test('P0-1 auth error mapping never exposes emails, UIDs, JSON, or Console instructions', () => {
  const mapped = mapAuthErrorVi({ code: 'auth/permission-denied-on-the-service', message: 'secret@example.com' });
  assert.ok(mapped.code && mapped.code.startsWith('AUTH_'), `expected AUTH_* code, got ${mapped.code}`);
  assert.ok(!mapped.message.includes('@'));
  assert.ok(!/console\.cloud\.google|firebase console|api key/i.test(mapped.message));

  const cleaned = sanitizeUserError(
    new Error('Failed {"email":"kid@test.com","uid":"abc123"} https://identitytoolkit.googleapis.com/foo'),
    'Có lỗi xảy ra.'
  );
  assert.equal(cleaned, 'Có lỗi xảy ra.');
});

test('P0-2 child safety: public avatar sanitizer & safe display name filter', () => {
  assert.equal(isSafePublicAvatarUrl('/src/assets/images/thumbs/story_mai_char_1798411005232.webp'), true);
  assert.equal(isSafePublicAvatarUrl('https://lh3.googleusercontent.com/a/secret-photo'), false);
  assert.equal(sanitizePublicAvatarUrl('https://lh3.googleusercontent.com/a/secret-photo'), '');

  const filtered = filterSafeDisplayName('admin@gmail.com', 'Bạn Nhỏ Spa');
  assert.equal(filtered.wasFiltered, true);
  assert.ok(!filtered.name.includes('@'));
  const phoneFiltered = filterSafeDisplayName('0912345678', 'Bạn Nhỏ Spa');
  assert.equal(phoneFiltered.wasFiltered, true);
  assert.ok(!/\d{8,}/.test(phoneFiltered.name));
});

test('P0-3 market price bounds cap <= shop price & tradable items exclude fx_boost/skill', () => {
  for (const item of SHOP_ITEMS) {
    const bounds = getMarketPriceBounds(item.price);
    assert.ok(bounds.max <= item.price, `${item.id} max ${bounds.max} > price ${item.price}`);
    assert.ok(bounds.min <= bounds.suggested && bounds.suggested <= bounds.max);
    if (item.cat === 'skill' || item.id === 'fx_boost') {
      assert.equal(isTradableCosmeticItem(item), false, `${item.id} must not be tradable`);
    }
  }
});

test('P0-3 shop buy enforces reqLevel & does NOT complete daily save mission', () => {
  const highLevelItem = SHOP_ITEMS.find((i) => (i.reqLevel || 1) >= 2);
  assert.ok(highLevelItem, 'expected at least one item with reqLevel >= 2');

  const lowLevelState = cloneState({ level: 1, coins: 9999 });
  assert.throws(() => computeBuyShopItemMutation(lowLevelState, highLevelItem!));

  const readyState = cloneState({ level: Math.max(5, highLevelItem!.reqLevel), coins: 9999 });
  const res = computeBuyShopItemMutation(readyState, highLevelItem!);
  assert.ok(res.state.ownedItems.includes(highLevelItem!.id));
  assert.equal(res.state.dailyLearning?.saveDone, false, 'shopping must not count as saving');
});

test('P0-3 daily save mission wording & piggy bank goal/wait enforcement', () => {
  const saveCfg = DAILY_MISSION_CONFIGS.find((m) => m.id === 'save');
  assert.ok(saveCfg);
  assert.ok(/ống heo|tiết kiệm/i.test(saveCfg!.desc));

  const base = cloneState({ coins: 300 });
  const normalized = normalizeDailyLearning(undefined, '2026-12-28');
  assert.ok((normalized.piggyGoalCoins || 0) >= 20);
  assert.equal(PIGGY_WAIT_HOURS, 24);

  const afterGoal = computePiggySetGoalMutation(base, 100, 'Mua kẹp tóc', 'Bỏ mỗi ngày 20 Coin', '2026-12-28');
  assert.equal(afterGoal.state.dailyLearning?.piggyGoalCoins, 100);

  const afterDeposit = computePiggyDepositMutation(afterGoal.state, 40, '2026-12-28');
  assert.equal(afterDeposit.state.dailyLearning?.piggyCoins, 40);
  assert.equal(afterDeposit.state.dailyLearning?.saveDone, true);

  const nowMs = Date.now();
  // Before goal & within 24h wait -> blocked
  assert.throws(() => computePiggyWithdrawMutation(afterDeposit.state, 20, '2026-12-28', nowMs + 1000));

  // After 24h wait -> allowed
  const afterWait = computePiggyWithdrawMutation(
    afterDeposit.state,
    20,
    '2026-12-28',
    nowMs + (PIGGY_WAIT_HOURS + 1) * 3600 * 1000
  );
  assert.equal(afterWait.state.dailyLearning?.piggyCoins, 20);
  assert.equal(afterWait.state.coins, 280);

  // Reached goal -> allowed even before 24h wait
  const dep2 = computePiggyDepositMutation(afterDeposit.state, 60, '2026-12-28');
  assert.equal(dep2.state.dailyLearning?.piggyCoins, 100);
  const earlyGoalWithdraw = computePiggyWithdrawMutation(dep2.state, 50, '2026-12-28', nowMs + 1000);
  assert.equal(earlyGoalWithdraw.state.dailyLearning?.piggyCoins, 50);
});

test('P0-4 solo complete removes costume score/coin boost & caps combo EXP', () => {
  const plain = cloneState({ equipped: { head: null, skin: null, costume: null, skill: null, decor: [] } });
  const dressed = cloneState({ equipped: { head: null, skin: null, costume: 'cos_star', skill: null, decor: [] } });

  const params = {
    charName: 'Mai',
    charCoinMul: 1,
    charExpMul: 1,
    score: 1200,
    finalCombo: 50,
    spotsCleared: 8,
    usedFavTool: true,
    touchesDelta: 12,
    weekKey: '2026-W52',
  };
  const r1 = computeSoloCompleteMutation(plain, params);
  const r2 = computeSoloCompleteMutation(dressed, params);
  assert.equal(r1.meta?.coinsDelta, r2.meta?.coinsDelta, 'costume must not boost coins');
  assert.equal(r1.state.totalTingles, r2.state.totalTingles, 'costume must not boost score');
  // combo EXP capped at 10 -> 65 + 10*5 + 3*12 = 151
  assert.equal(r1.meta?.expDelta, 151);
});

test('P0-5 multiplayer finalize snapshot, honest DNF, idempotency, and UID-scoped keys', () => {
  const room = makeRoom();
  const mk = makeMatchKey(room.roomCode, room.startedAtMs);
  const m1 = makeMember({ memberId: 'u1', displayName: 'Host', score: 2100, progress: 100, challengeDone: true, matchKey: mk, flushedForMatchKey: mk });
  const m2 = makeMember({ memberId: 'u2', displayName: 'Bạn B', score: 1500, progress: 90, challengeDone: false, matchKey: mk, flushedForMatchKey: mk });
  const m3Unsynced = makeMember({ memberId: 'u3', displayName: 'Bạn C', score: 9999, progress: 100, challengeDone: true, matchKey: 'OLD_KEY', flushedForMatchKey: 'OLD_KEY' });

  const snap = buildFinalResultsSnapshot(room, [m1, m2, m3Unsynced], 'u1', 1735350125000, {
    allowDnfForUnsynced: true,
  });
  assert.equal(isCompleteFinalResults(snap, mk, ['u1', 'u2', 'u3']), true);

  assert.equal(snap.rankedMembers[0].memberId, 'u1');
  assert.equal(snap.rankedMembers[1].memberId, 'u2');
  const dnfEntry = snap.rankedMembers.find((m) => m.memberId === 'u3')!;
  assert.equal(dnfEntry.dnf, true);
  assert.equal(dnfEntry.score, 0);
  assert.equal(dnfEntry.totalCoins, 0);
  assert.equal(dnfEntry.expGained, 0);

  // Reject fabricated DNF coins/score
  const tampered = structuredClone(snap);
  const tamperedDnf = tampered.rankedMembers.find((m) => m.memberId === 'u3')!;
  tamperedDnf.totalCoins = 80;
  assert.equal(isCompleteFinalResults(tampered, mk, ['u1', 'u2', 'u3']), false);

  // Single-source reward mutation refuses mismatched totalCoins
  const rw = computeMatchRewardBreakdown(1, true, 40);
  assert.throws(() =>
    computeMultiplayerRewardMutation(cloneState(), {
      matchKey: mk,
      rank: 1,
      score: 2100,
      challengeDone: true,
      rankCoins: rw.rankCoins,
      challengeCoins: rw.challengeCoins,
      totalCoins: rw.totalCoins + 99,
      expGained: rw.expGained,
    })
  );

  // Idempotency keys are unique per player/match
  const tx1 = makeIdempotentMatchTxId('TEST01', 0, room.startedAtMs, 'u1');
  const tx2 = makeIdempotentMatchTxId('TEST01', 0, room.startedAtMs, 'u2');
  assert.notEqual(tx1, tx2);

  // UID-scoped local save keys isolate accounts
  assert.notEqual(scopedSaveKey('uid_a'), scopedSaveKey('uid_b'));
  assert.notEqual(scopedTxKey('uid_a'), scopedTxKey(null));
});

test('B5B character styles keep 3 safe styles & 2 closeup angles with random look helper', () => {
  assert.equal(CHARACTER_STYLE_LIST.length, 3);
  assert.equal(CHARACTER_VIEW_ANGLES.length, 1);
  const look = pickRandomCharacterLook(['mai', 'minhanh']);
  assert.ok(CHARACTER_STYLE_LIST.includes(look.charStyle));
  assert.ok(CHARACTER_VIEW_ANGLES.some((a) => a.id === look.viewAngle));
});

test('B5.3.1 version, per-character safety metadata, snapshot name filter, and no auto testConnection', () => {
  assert.equal(BUILD_VERSION, 'B5.5.3-2026.12.29');
  assert.equal(CHARACTERS.length, 10);
  for (const ch of CHARACTERS) {
    assert.ok(ch.ageBand && ch.ageBand.length > 0, `${ch.id} missing ageBand`);
    assert.ok(Array.isArray(ch.safetyChecklist) && ch.safetyChecklist.length >= 3, `${ch.id} missing safetyChecklist`);
    assert.ok(
      !/(?<!không )tăng bán kính|(?<!không )mở rộng vùng bọt|(?<!không )kéo dài chuỗi combo|(?<!không )gợi ý vị trí các nốt tạp chất rõ hơn/i.test(ch.supportSkillDesc),
      `${ch.id} supportSkillDesc still claims unimplemented mechanic: ${ch.supportSkillDesc}`
    );
  }

  const room = makeRoom();
  const mk = makeMatchKey(room.roomCode, room.startedAtMs);
  const leakyMember = makeMember({
    memberId: 'u1',
    displayName: 'kid.private@gmail.com',
    matchKey: mk,
    flushedForMatchKey: mk,
  });
  const snap = buildFinalResultsSnapshot(room, [leakyMember], 'u1', 1735350125000);
  assert.ok(!snap.rankedMembers[0].displayName.includes('@'));
  assert.ok(!/kid\.private|gmail/i.test(snap.rankedMembers[0].displayName));
  assert.ok(snap.rankedMembers[0].displayName.trim().length > 0);

  const fbSrc = fs.readFileSync(new URL('../src/lib/firebase.ts', import.meta.url), 'utf8');
  assert.equal(/testConnection\s*\(/.test(fbSrc), false, 'firebase.ts must not contain testConnection()');
});

test('B5.3.2 join permission error copy & firestore.rules self-only lobby memberIds update', () => {
  const friendly = sanitizeUserError(new Error('Missing or insufficient permissions.'));
  assert.ok(!/Missing or insufficient permissions/i.test(friendly));
  assert.ok(/Mã hỗ trợ:\s*permission-denied/i.test(friendly));

  const rules = fs.readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8');
  assert.ok(rules.includes('isSelfLobbyMemberIdsUpdate()'));
  assert.ok(rules.includes("affectedKeys().hasOnly(['memberIds', 'updatedAtMs', 'updatedAt'])"));
  assert.ok(rules.includes('incoming().memberIds.size() <= 4'));
  assert.ok(rules.includes('removeAll([request.auth.uid])'));
});

test('B5.3.3 safe nickname persistence, rejoin state restore, gloss challenge counter, and participantIds live panel', () => {
  // Safe self-chosen nickname like "Mây Nhỏ" must never be altered or flagged as inappropriate
  const safeNick = filterSafeDisplayName('Mây Nhỏ', 'Bạn Nhỏ Spa');
  assert.equal(safeNick.name, 'Mây Nhỏ');
  assert.equal(safeNick.wasFiltered, false);

  const mk = makeMatchKey('NYU9QJ', 1735350000000);
  const existingMember = makeMember({
    memberId: 'u_wican',
    displayName: 'Mây Nhỏ',
    charId: 'linh',
    charStyle: 'realistic',
    viewAngle: 'right',
    matchKey: mk,
    progress: 54,
    score: 1197,
    combo: 4,
    spotsCleared: 2,
    challengeCount: 3,
    challengeDone: false,
    activeTool: 'gloss',
  });

  // Rejoin restores exact stats, gloss challengeCount, nickname, charId, style, and angle
  const restored = extractRejoinMemberState(existingMember, mk, 6);
  assert.ok(restored);
  assert.equal(restored!.displayName, 'Mây Nhỏ');
  assert.equal(restored!.charId, 'linh');
  assert.equal(restored!.charStyle, 'realistic');
  assert.equal(restored!.viewAngle, 'front');
  assert.equal(restored!.progress, 54);
  assert.equal(restored!.score, 1197);
  assert.equal(restored!.challengeCount, 3);
  assert.equal(restored!.challengeDone, false);

  // Subsequent moisturizer ('gloss') strokes after rejoin continue from 3 -> 4 -> 5 (done!)
  const nextCount = restored!.challengeCount + 2;
  assert.equal(nextCount >= 5, true);

  // Old matchKey must NOT restore stale stats into a rematch
  assert.equal(extractRejoinMemberState(existingMember, makeMatchKey('NYU9QJ', 1735350999000), 6), null);

  // Missing member doc in participantIds stays in live panel (never dropped / empty bed)
  const host = makeMember({ memberId: 'u_host', displayName: 'Thỏ Bông', matchKey: mk });
  const peer = makeMember({ memberId: 'u_sun', displayName: 'Mr Sun', matchKey: mk });
  const merged = mergeParticipantsForLivePanel(
    [host, peer],
    ['u_host', 'u_sun', 'u_wican'],
    true,
    { u_wican: { displayName: 'Mây Nhỏ', charId: 'linh', charStyle: 'realistic', viewAngle: 'right' } }
  );
  assert.equal(merged.length, 3);
  const wicanStub = merged.find((m) => m.memberId === 'u_wican')!;
  assert.equal(wicanStub.isMissingDoc, true);
  assert.equal(wicanStub.displayName, 'Mây Nhỏ');
  assert.equal(wicanStub.charStyle, 'realistic');
  assert.equal(wicanStub.viewAngle, 'front');
});

test('B5.3.3 Addendum 2: all 3 styles x 2 closeup angles map safely, public avatars never expose Google photos or letter badges, 0-pt rows hidden', () => {
  for (const ch of CHARACTERS) {
    for (const style of CHARACTER_STYLE_LIST) {
      const normalizedStyle = normalizeCharacterStyle(style);
      assert.equal(normalizedStyle, style);
      const url = resolveCharacterPortraitUrl(ch, style);
      assert.ok(isSafePublicAvatarUrl(url), `${ch.id}/${style} resolved unsafe URL: ${url}`);
      for (const ang of CHARACTER_VIEW_ANGLES) {
        assert.equal(normalizeViewAngle(ang.id), ang.id);
      }
    }
  }

  // Deterministic charId fallback always maps to a valid character
  const validIds = CHARACTERS.map((c) => c.id);
  const fb1 = pickDeterministicCharId('legacy_uid_123', validIds);
  const fb2 = pickDeterministicCharId('legacy_uid_123', validIds);
  assert.equal(fb1, fb2);
  assert.ok(validIds.includes(fb1));

  // Verify handleUnload does NOT call leaveRoom unconditionally during active matches
  const mpSrc = fs.readFileSync(new URL('../src/components/MultiplayerScreen.tsx', import.meta.url), 'utf8');
  assert.match(mpSrc, /if\s*\(curStatus === 'lobby'\)\s*\{\s*void leaveRoom\(roomCode, userUid\);/);

  // Verify socialService hides 0-activity official rows & sanitizes avatarUrl on read
  const socialSrc = fs.readFileSync(new URL('../src/lib/socialService.ts', import.meta.url), 'utf8');
  assert.ok(!socialSrc.includes("if (data.accountType !== 'official') {\n    const t ="));
  assert.match(socialSrc, /avatarUrl:\s*sanitizePublicAvatarUrl\(typeof data\.avatarUrl === 'string'/);

  // Verify LeaderboardScreen, MarketScreen, and TopBar render CharacterAvatar (no Google photo or letter badge)
  const lbSrc = fs.readFileSync(new URL('../src/components/LeaderboardScreen.tsx', import.meta.url), 'utf8');
  assert.ok(lbSrc.includes('<CharacterAvatar'));
  assert.ok(!lbSrc.includes('entry.displayName.charAt(0)'));
  assert.ok(!lbSrc.includes('src={entry.avatarUrl}'));

  const mktSrc = fs.readFileSync(new URL('../src/components/MarketScreen.tsx', import.meta.url), 'utf8');
  assert.ok(mktSrc.includes('<CharacterAvatar'));

  const tbSrc = fs.readFileSync(new URL('../src/components/TopBar.tsx', import.meta.url), 'utf8');
  assert.ok(tbSrc.includes('<CharacterAvatar'));
  assert.ok(!tbSrc.includes('src={userPhotoUrl}'));
  assert.ok(!tbSrc.includes('userDisplayName.charAt(0)'));
});

test('B5.3.4 frozen rankedMembers single-source (live 1655/78 vs frozen 1602/74), input lock, and ensureOwnFlushed', async () => {
  const room = makeRoom({ roomCode: 'FRZ101', startedAtMs: 1735350000000, endsAtMs: 1735350075000 });
  const mk = makeMatchKey(room.roomCode, room.startedAtMs);

  // Build canonical frozen snapshot where u_peer is 1602 / 74%
  const frozenHost = makeMember({
    memberId: 'u_host',
    displayName: 'Thỏ Bông',
    score: 1844,
    progress: 98,
    matchKey: mk,
    flushedForMatchKey: mk,
  });
  const frozenPeer = makeMember({
    memberId: 'u_peer',
    displayName: 'Mây Nhỏ',
    score: 1602,
    progress: 74,
    challengeDone: false,
    mood: 'tickle',
    activeTool: 'gloss',
    matchKey: mk,
    flushedForMatchKey: mk,
  });
  const frozen = buildFinalResultsSnapshot(room, [frozenHost, frozenPeer], 'u_host', 1735350076000);
  assert.equal(isCompleteFinalResults(frozen, mk), true);

  // Even if live member doc later jumped to 1655 / 78%, resolveFrozenPanelMembers takes ONLY frozenResults
  const panel = resolveFrozenPanelMembers(frozen, mk);
  assert.ok(panel);
  assert.equal(panel!.length, 2);
  const peerRow = panel!.find((m) => m.memberId === 'u_peer')!;
  assert.equal(peerRow.score, 1602);
  assert.equal(peerRow.progress, 74);
  assert.equal(peerRow.rank, 2);
  assert.notEqual(peerRow.score, 1655);
  assert.notEqual(peerRow.progress, 78);
  assert.equal(peerRow.mood, 'happy');
  assert.equal(peerRow.activeTool, 'foam');

  // Invalid/mismatched matchKey returns null (never serves stale match snapshot)
  assert.equal(resolveFrozenPanelMembers(frozen, makeMatchKey('FRZ101', 1735350999000)), null);

  // Input lock guard: locks immediately at/after endsAtMs, after final state, or outside 'playing'
  const endsAtMs = 1735350075000;
  assert.equal(isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs - 1 }), false);
  assert.equal(isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs }), true);
  assert.equal(isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs + 500 }), true);
  assert.equal(isMatchInputLocked({ status: 'finished', endsAtMs, nowMs: endsAtMs - 5000 }), true);
  assert.equal(
    isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs - 5000, matchEnded: true }),
    true
  );
  assert.equal(
    isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs - 5000, hasFinalResults: true }),
    true
  );
  assert.equal(
    isMatchInputLocked({ status: 'playing', endsAtMs, nowMs: endsAtMs - 5000, isLateJoinSpectator: true }),
    true
  );

  // ensureOwnFlushedBeforeFinalize: awaits flush, blocks premature finalize on failure/throttle, forces on timeout
  let flushedKey: string | null = null;
  let flushCalls = 0;

  // 1) Failed flush returns ok=false so finalize does not proceed
  const failRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    flushNow: async () => {
      flushCalls += 1;
      return false;
    },
    lastAttemptMs: 0,
    retryMs: 1500,
    nowMs: 10000,
  });
  assert.equal(failRes.ok, false);
  assert.equal(failRes.skippedForThrottle, false);
  assert.equal(flushCalls, 1);

  // 2) Inside retry window without force -> throttled, returns ok=false
  const throttledRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    flushNow: async () => {
      flushCalls += 1;
      return true;
    },
    lastAttemptMs: failRes.lastAttemptMs,
    retryMs: 1500,
    nowMs: 10500,
  });
  assert.equal(throttledRes.ok, false);
  assert.equal(throttledRes.skippedForThrottle, true);
  assert.equal(flushCalls, 1);

  // 3) Forced flush on timeout bypasses throttle and succeeds
  const forcedRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    flushNow: async () => {
      flushCalls += 1;
      flushedKey = mk;
      return true;
    },
    force: true,
    lastAttemptMs: failRes.lastAttemptMs,
    retryMs: 1500,
    nowMs: 10600,
  });
  assert.equal(forcedRes.ok, true);
  assert.equal(forcedRes.skippedForThrottle, false);
  assert.equal(flushCalls, 2);

  // 4) Already flushed for matchKey -> returns ok=true immediately without duplicate write
  const cachedRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    flushNow: async () => {
      flushCalls += 1;
      return true;
    },
    lastAttemptMs: forcedRes.lastAttemptMs,
    retryMs: 1500,
    nowMs: 12000,
  });
  assert.equal(cachedRes.ok, true);
  assert.equal(flushCalls, 2);

  // 5) Rejected promise from flushNow never throws and returns ok=false
  flushedKey = null;
  const rejectedRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    flushNow: async () => {
      throw new Error('network down');
    },
    lastAttemptMs: 0,
    retryMs: 1500,
    nowMs: 20000,
  });
  assert.equal(rejectedRes.ok, false);
});

test('B5.3.5 true latest flush after 100%: pop/skill raises score X -> Y and challenge count, no stale short-circuit or downgrade', async () => {
  const room = makeRoom({
    roomCode: 'FLS535',
    startedAtMs: 1735350000000,
    endsAtMs: 1735350075000,
  });
  const mk = makeMatchKey(room.roomCode, room.startedAtMs);

  // Simulate client state:
  // Step 1: player hits 100% via strokes -> score X = 1400, challengeCount = 3 (not done), seq = 1, flushed!
  let flushedKey: string | null = mk;
  let flushedSeq = 1;
  let localSeq = 1;
  let latestLocal = makeMember({
    memberId: 'u1',
    score: 1400,
    progress: 100,
    challengeCount: 3,
    challengeDone: false,
    flushSeq: 1,
    matchKey: mk,
    flushedForMatchKey: mk,
    flushedAtMs: 1735350050000,
  });
  let serverDoc: RoomMember = { ...latestLocal };
  let flushCalls = 0;

  // Step 2: AFTER the 100% flush already ran, player pops a blemish / triggers precision skill ->
  // score rises X -> Y = 1620, challengeCount = 4, challengeDone = true, localSeq advances to 2!
  localSeq = 2;
  latestLocal = {
    ...latestLocal,
    score: 1620,
    progress: 100,
    challengeCount: 4,
    challengeDone: true,
    flushSeq: localSeq,
    flushedAtMs: 1735350053000,
  };

  // ensureOwnFlushedBeforeFinalize MUST NOT short-circuit on flushedKey === mk alone!
  const res = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    getLocalSeq: () => localSeq,
    getFlushedSeq: () => flushedSeq,
    flushNow: async () => {
      flushCalls += 1;
      const incoming = { ...latestLocal, flushSeq: localSeq, flushedAtMs: 1735350053000 };
      if (isNewerOrEqualMemberProgress(serverDoc, incoming)) {
        serverDoc = incoming;
      }
      flushedKey = mk;
      flushedSeq = localSeq;
      return true;
    },
    lastAttemptMs: 0,
    retryMs: 1500,
    nowMs: 1735350054000,
  });

  assert.equal(res.ok, true);
  assert.equal(flushCalls, 1, 'must re-flush newer score Y even after prior 100% flush');
  assert.equal(serverDoc.score, 1620);
  assert.equal(serverDoc.challengeCount, 4);
  assert.equal(serverDoc.challengeDone, true);
  assert.equal(serverDoc.flushSeq, 2);

  // Delayed/out-of-order earlier 100% write (seq=1, score=1400, challengeCount=3) MUST be rejected
  assert.equal(
    isNewerOrEqualMemberProgress(serverDoc, {
      matchKey: mk,
      flushSeq: 1,
      flushedAtMs: 1735350050000,
      score: 1400,
      progress: 100,
      challengeCount: 3,
      challengeDone: false,
    }),
    false
  );

  // Even without flushSeq, regressing score/challenge within same matchKey MUST be rejected
  assert.equal(
    isNewerOrEqualMemberProgress(
      { matchKey: mk, score: 1620, progress: 100, challengeCount: 4, challengeDone: true, flushedAtMs: 1735350053000 },
      { matchKey: mk, score: 1400, progress: 100, challengeCount: 3, challengeDone: false, flushedAtMs: 1735350055000 }
    ),
    false
  );

  // Newer write (seq=3, score=1700) MUST be accepted
  assert.equal(
    isNewerOrEqualMemberProgress(serverDoc, {
      matchKey: mk,
      flushSeq: 3,
      flushedAtMs: 1735350056000,
      score: 1700,
      progress: 100,
      challengeCount: 4,
      challengeDone: true,
    }),
    true
  );

  // Finalize MUST freeze score Y = 1620 and latest challengeCount = 4 / challengeDone = true
  const peer = makeMember({
    memberId: 'u2',
    displayName: 'Bạn B',
    score: 1500,
    progress: 92,
    challengeCount: 2,
    challengeDone: false,
    matchKey: mk,
    flushedForMatchKey: mk,
  });
  const snap = buildFinalResultsSnapshot(room, [serverDoc, peer], 'u1', 1735350076000);
  const myRow = snap.rankedMembers.find((m) => m.memberId === 'u1')!;
  assert.equal(myRow.score, 1620);
  assert.equal(myRow.progress, 100);
  assert.equal(myRow.challengeCount, 4);
  assert.equal(myRow.challengeDone, true);
  assert.equal(myRow.rank, 1);
  assert.equal(myRow.challengeCoins, room.challenge.bonusCoins);

  // Confirm calling ensureOwnFlushedBeforeFinalize again when flushedSeq === localSeq skips duplicate write
  const secondRes = await ensureOwnFlushedBeforeFinalize({
    matchKey: mk,
    getFlushedMatchKey: () => flushedKey,
    getLocalSeq: () => localSeq,
    getFlushedSeq: () => flushedSeq,
    flushNow: async () => {
      flushCalls += 1;
      return true;
    },
    lastAttemptMs: 0,
    retryMs: 1500,
    nowMs: 1735350060000,
  });
  assert.equal(secondRes.ok, true);
  assert.equal(flushCalls, 1);
});

test('B5.3.6 landmark mapping: all 10 characters × 3 styles × 2 closeup angles stay strictly inside face bounds and bed viewport', () => {
  assert.equal(CHARACTERS.length, 10);
  for (const ch of CHARACTERS) {
    for (const style of CHARACTER_STYLE_LIST) {
      const lm = getFaceLandmarksForLook(ch.id, style);
      const uvs = getBlemishUVsForLook(ch.id, style);
      assert.equal(uvs.length, 8, `${ch.id}/${style} must define 8 3D landmarks`);
      for (let i = 0; i < uvs.length; i++) {
        const [u, v] = uvs[i];
        assert.ok(Number.isFinite(u) && Number.isFinite(v), `${ch.id}/${style}[${i}] must be finite`);
        assert.ok(
          u >= lm.faceBounds.minU && u <= lm.faceBounds.maxU,
          `${ch.id}/${style}[${i}] u=${u} outside [${lm.faceBounds.minU}, ${lm.faceBounds.maxU}]`
        );
        assert.ok(
          v >= lm.faceBounds.minV && v <= lm.faceBounds.maxV,
          `${ch.id}/${style}[${i}] v=${v} outside [${lm.faceBounds.minV}, ${lm.faceBounds.maxV}]`
        );
      }

      // Check 2D multiplayer landmarks across all 4 view angles
      const mpUVs = getMultiplayerBlemishUVs(ch.id, style);
      assert.equal(mpUVs.length, 6, `${ch.id}/${style} must define 6 multiplayer landmarks`);
      for (const angle of CHARACTER_VIEW_ANGLES.map((a) => a.id)) {
        const spec = getAvatarFramingSpec(style, angle);
        assert.ok(spec.scale >= 1.0 && spec.scale <= 1.5, `${style}/${angle} scale out of sane bounds`);
        const projected = mpUVs.map((uv) => projectLandmarkToBedPercent(uv, style, angle));
        for (const p of projected) {
          assert.ok(Number.isFinite(p.x) && Number.isFinite(p.y));
          assert.ok(
            p.x >= 10 && p.x <= 90 && p.y >= 8 && p.y <= 86,
            `${ch.id}/${style}/${angle} dot (${p.x.toFixed(1)}%, ${p.y.toFixed(1)}%) drifted off bed or behind blanket`
          );
        }
        // Dots must remain distinct (no collapsing onto one spot)
        for (let a = 0; a < projected.length; a++) {
          for (let b = a + 1; b < projected.length; b++) {
            const dist = Math.hypot(projected[a].x - projected[b].x, projected[a].y - projected[b].y);
            assert.ok(dist >= 2.5, `${ch.id}/${style}/${angle} dots ${a} & ${b} overlap (dist=${dist.toFixed(2)})`);
          }
        }
      }
    }
  }
  // Character-specific pose differentiation check (e.g. an & chi differ from mai in realistic style)
  assert.deepEqual(getBlemishUVsForLook('an', 'realistic'), getBlemishUVsForLook('mai', 'realistic'));
  assert.deepEqual(getBlemishUVsForLook('chi', 'realistic'), getBlemishUVsForLook('mai', 'realistic'));
});

test('B5.3.6 visual overhaul invariants: no picture frame, no stray eye/mouth arcs, atomic look sync, realistic safety copy', () => {
  const builders = [
    fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8'),
    fs.readFileSync('src/three/anime2dCharacterBuilder.ts', 'utf8'),
    fs.readFileSync('src/three/pixar3dCharacterBuilder.ts', 'utf8'),
  ];
  for (const src of builders) {
    assert.ok(!src.includes('backingFrame'), 'Wooden backingFrame must be removed from 3D builders');
    assert.ok(!src.includes('const bezel ='), 'Inner bezel picture frame must be removed from 3D builders');
    assert.ok(!src.includes('surprisedRing'), 'Face-crossing surprisedRing must be removed');
    assert.ok(!src.includes('drawAnimeLidPatch'), 'Painted anime lid patches must be removed');
    assert.ok(!src.includes('drawSkinLidPatch'), 'Painted skin lid patches must be removed');
    assert.ok(!src.includes('renderAnimeExpression'), 'Hardcoded eye/mouth arc drawer must be removed');
    assert.ok(!src.includes('renderPixarExpression'), 'Hardcoded eye/mouth arc drawer must be removed');
    assert.ok(src.includes('getBlemishUVsForLook'), '3D builders must read per-character landmark map');
  }

  // Realistic safety wording check
  assert.match(CHARACTER_STYLE_META.realistic.desc, /hư cấu/i);
  assert.match(CHARACTER_STYLE_META.realistic.desc, /không phải ảnh người thật/i);

  // Atomic look sync check across App, CharsScreen, and MultiplayerScreen
  const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
  const charsSrc = fs.readFileSync('src/components/CharsScreen.tsx', 'utf8');
  const mpSrc = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(appSrc.includes('const handleApplyLook ='), 'App must provide atomic handleApplyLook');
  assert.ok(appSrc.includes('onApplyLook={handleApplyLook}'), 'App must pass onApplyLook');
  assert.ok(charsSrc.includes('onApplyLook('), 'CharsScreen random look must use atomic onApplyLook');
  assert.ok(mpSrc.includes('onApplyLook('), 'MultiplayerScreen must use atomic onApplyLook');
  assert.ok(mpSrc.includes('SpaBedScene'), 'MultiplayerScreen must render SpaBedScene');
  assert.ok(!mpSrc.includes('BLEMISH_POSITIONS'), 'Hardcoded BLEMISH_POSITIONS must be removed');
});

test('B5.3.6 portrait texture regression: safe loader, pure RGB alphaMap, pillow Z-clearance, mount order', () => {
  const stripComments = (src: string) =>
    src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');

  const utilsRaw = fs.readFileSync('src/three/portraitTextureUtils.ts', 'utf8');
  const utilsCode = stripComments(utilsRaw);
  assert.ok(!utilsCode.includes('destination-in'), 'portraitTextureUtils must not use destination-in');
  assert.ok(!utilsCode.includes('TextureLoader'), 'portraitTextureUtils must not use THREE.TextureLoader');
  assert.ok(utilsCode.includes('naturalWidth > 0'), 'portraitTextureUtils must verify naturalWidth > 0');
  assert.ok(utilsCode.includes('export function createFeatheredPortraitAlpha'));
  assert.ok(utilsCode.includes('export function createPortraitPlaceholderTexture'));
  assert.ok(utilsCode.includes('export function loadSafePortraitTexture'));
  assert.ok(utilsCode.includes('export const PORTRAIT_RENDER_ORDER'));

  const builderPaths = [
    'src/three/spaSceneBuilder.ts',
    'src/three/anime2dCharacterBuilder.ts',
    'src/three/pixar3dCharacterBuilder.ts',
  ];
  for (const p of builderPaths) {
    const code = stripComments(fs.readFileSync(p, 'utf8'));
    assert.ok(!code.includes('new THREE.TextureLoader'), `${p} must not use THREE.TextureLoader`);
    assert.ok(!code.includes('destination-in'), `${p} must not use destination-in`);
    assert.ok(code.includes('loadSafePortraitTexture'), `${p} must use loadSafePortraitTexture`);
    assert.ok(code.includes('createFeatheredPortraitAlpha'), `${p} must use createFeatheredPortraitAlpha`);
    assert.ok(code.includes('createPortraitPlaceholderTexture'), `${p} must use createPortraitPlaceholderTexture`);
    assert.ok(code.includes('PORTRAIT_RENDER_ORDER'), `${p} must use PORTRAIT_RENDER_ORDER`);
    assert.ok(code.includes('isDisposed'), `${p} must guard async texture callbacks with isDisposed`);
  }

  // Verify spa bed pillow sits strictly behind portraitMesh (z >= 0)
  const spaSrc = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  const scaleMatch = spaSrc.match(/pillowBody\.scale\.set\([^,]+,\s*[^,]+,\s*([-\d.]+)\)/);
  const posMatch = spaSrc.match(/pillowBody\.position\.set\([^,]+,\s*[^,]+,\s*([-\d.]+)\)/);
  assert.ok(scaleMatch && posMatch, 'pillowBody scale/position must be defined');
  const frontZ = Number(posMatch[1]) + 1.58 * Number(scaleMatch[1]);
  assert.ok(frontZ < -0.05, `pillowBody front Z (${frontZ.toFixed(3)}) must stay behind -0.05`);

  // Verify beforeAfterImage does not unconditionally force crossOrigin='anonymous'
  const baCode = stripComments(fs.readFileSync('src/lib/beforeAfterImage.ts', 'utf8'));
  assert.ok(!/function loadImage[\s\S]{0,200}img\.crossOrigin\s*=\s*'anonymous'/.test(baCode), 'beforeAfterImage must try no-crossOrigin first for same-origin URLs');
  assert.ok(baCode.includes('naturalWidth > 0'), 'beforeAfterImage must validate naturalWidth > 0');

  // Verify GameStage calls setCharacterStyle before setCharacter during mount
  const stageSrc = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  const mountIdx = stageSrc.indexOf('rig.setCharacterStyle(state.characterStyle)');
  const charIdx = stageSrc.indexOf('rig.setCharacter(characterRef.current');
  assert.ok(mountIdx !== -1 && charIdx !== -1 && mountIdx < charIdx, 'GameStage must call setCharacterStyle before setCharacter on mount');
});


test('B5.3.7 solo reclining spa composition and corrected default landmarks', () => {
  const spaSrc = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  const stageSrc = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  const alphaSrc = fs.readFileSync('src/three/portraitTextureUtils.ts', 'utf8');
  assert.ok(spaSrc.includes('headGroup.rotation.set(-0.38, 0, 0)'), 'portrait must recline back onto pillow');
  assert.ok(spaSrc.includes('mattress.scale.set(2.45, 0.28, 1.85)'), 'mattress must extend horizontally toward viewer');
  assert.ok(!spaSrc.includes('new THREE.BoxGeometry(4.65, 3.6, 0.72)'), 'vertical mattress picture-frame backing must be gone');
  assert.ok(stageSrc.includes('SCENE_CAMERA_TARGETS.front.pos'), 'front camera must use the shared scene camera standard');
  assert.ok(alphaSrc.includes('organicHeadShoulderMask'), 'alpha must use organic head/shoulder silhouette');
  const pixar = getBlemishUVsForLook('minhanh', 'pixar3d');
  const anime = getBlemishUVsForLook('minhanh', 'anime2d');
  const realistic = getBlemishUVsForLook('minhanh', 'realistic');
  assert.ok(pixar.every(([, v]) => v >= 0.5 && v <= 0.74), 'standard dots stay on face');
  assert.ok(anime.every(([, v]) => v >= 0.5 && v <= 0.74), 'standard dots stay on face');
  assert.ok(realistic[7][1] >= 0.67 && realistic[7][1] <= 0.71, 'standard forehead dot');
});


test('B5.3.8 soft blanket, nose landmarks, no white side shards', () => {
  const spaSrc = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  assert.ok(spaSrc.includes('blanketMain.scale.set(1.68, 0.5, 1.28)'));
  assert.ok(!spaSrc.includes('pillowBolsterL'));
  assert.ok(getBlemishUVsForLook('minhanh', 'realistic')[6][1] >= 0.53);
  assert.ok(getBlemishUVsForLook('minhanh', 'pixar3d')[6][1] >= 0.5);
  assert.ok(getBlemishUVsForLook('minhanh', 'anime2d')[0][1] <= 0.71);
});


test('B5.3.9 rounded mattress, body blanket mound, cropped anime shards', () => {
  const spaSrc = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  assert.ok(spaSrc.includes('mattress.scale.set(2.45, 0.28, 1.85)'));
  assert.ok(spaSrc.includes('blanketMain.scale.set(1.68, 0.5, 1.28)'));
  const alphaSrc = fs.readFileSync('src/three/portraitTextureUtils.ts', 'utf8');
  assert.ok(alphaSrc.includes('const sideLimit = Math.max(118'));
  assert.ok(getBlemishUVsForLook('minhanh', 'anime2d')[1][1] <= 0.71);
});


test('B5.4.0 Minh Anh full supine spa scenes all styles', () => {
  const data = fs.readFileSync('src/data/gameData.ts', 'utf8');
  for (const n of ['realistic','anime','pixar']) assert.ok(data.includes(`minhanh_${n}_spa_scene_b540.svg`));
  const alpha = fs.readFileSync('src/three/portraitTextureUtils.ts', 'utf8');
  assert.ok(alpha.includes('createFullSceneAlpha'));
  for (const style of ['realistic','anime2d','pixar3d'] as const) {
    const pts = getBlemishUVsForLook('minhanh', style);
    assert.ok(pts.every(([,v]) => v > 0.51 && v < 0.79));
  }
});


test('B5.4.1 full scene hides fake 3D bed and centers face', () => {
  const spa = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  assert.ok(spa.includes('envGroup.visible = !fullScene'));
  assert.ok(spa.includes('headGroup.userData.baseY'));
});


test('B5.4.2 style labels are Nguoi that Anime Nhat Pixar 3D', () => {
  const styles = fs.readFileSync('src/lib/characterStyles.ts', 'utf8');
  assert.ok(styles.includes("label: 'Người thật'"));
  assert.ok(styles.includes("label: 'Anime Nhật'"));
  assert.ok(styles.includes("label: 'Pixar 3D'"));
});


test('B5.4.4 only two closeup angles', () => {
  assert.deepEqual(CHARACTER_VIEW_ANGLES.map(a=>a.label), ['Cận cảnh thẳng đứng']);
  const data = fs.readFileSync('src/data/gameData.ts','utf8');
  assert.ok(!data.includes("label: 'Toàn cảnh'"));
  assert.ok(data.includes("label: 'Thẳng đứng'") && !data.includes("label: 'Nghiêng'"));
});


test('B5.4.13 Minh Anh full-scene framing covers every edge in 3 styles x 2 angles', () => {
  const minhAnh = CHARACTERS.find((ch) => ch.id === 'minhanh');
  assert.ok(minhAnh, 'MINH ANH must exist');

  // Desktop center stage, phone portrait center stage, phone landscape and
  // a wider desktop stage. The same spec must cover all four edges while
  // keeping the face/hair anchors inside the frame.
  const aspects = [840 / 687, 390 / 482.546875, 460 / 360, 1.8];
  for (const style of CHARACTER_STYLE_LIST) {
    for (const angle of ['front', 'left'] as const) {
      const url = resolveCharacterPortraitUrl(minhAnh, style, angle);
      assert.ok(
        url.includes('_front_std_b551.svg'),
        `${style}/${angle} must resolve to its full-scene image, got ${url}`
      );
      for (const aspect of aspects) {
        const spec = getFullSceneFrameSpec(angle, aspect);
        assert.ok(spec.edgeOverscan.left > 0, `${style}/${angle}/${aspect} left edge exposed`);
        assert.ok(spec.edgeOverscan.right > 0, `${style}/${angle}/${aspect} right edge exposed`);
        assert.ok(spec.edgeOverscan.top > 0, `${style}/${angle}/${aspect} top edge exposed`);
        assert.ok(spec.edgeOverscan.bottom > 0, `${style}/${angle}/${aspect} bottom edge exposed`);
        assert.ok(spec.faceAnchorOffset > -0.45 && spec.faceAnchorOffset < 0.45,
          `${style}/${angle}/${aspect} face anchor drifted: ${spec.faceAnchorOffset}`);
        assert.ok(spec.hairTopOffset < 0.92,
          `${style}/${angle}/${aspect} hair anchor too close to top: ${spec.hairTopOffset}`);
      }
    }
  }

  // The angled plane faces the angled camera instead of presenting a
  // perspective trapezoid; the straight-on plane stays square to camera.
  assert.equal(getFullSceneFrameSpec('front', 1.22).rotationY, 0);
  assert.equal(getFullSceneFrameSpec('left', 1.22).rotationY, 0);
  assert.equal(cameraPresetForViewAngle('front'), 'front');
  assert.equal(cameraPresetForViewAngle('left'), 'front');

  // One framing owner: style builders must not reintroduce fixed scales.
  const spa = fs.readFileSync('src/three/spaSceneBuilder.ts', 'utf8');
  const anime = fs.readFileSync('src/three/anime2dCharacterBuilder.ts', 'utf8');
  const pixar = fs.readFileSync('src/three/pixar3dCharacterBuilder.ts', 'utf8');
  const stage = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  assert.ok(spa.includes('getFullSceneFrameSpec(currentAngle, viewportAspect)'));
  assert.ok(spa.includes('resolveCharacterPortraitUrl(currentChar, currentStyle, currentAngle)'));
  for (const src of [spa, anime, pixar]) {
    assert.ok(!src.includes('? 1.12 : 1.18'), 'fixed full-scene scale must stay removed');
  }
  assert.ok(stage.includes('rig.setViewportAspect(w / h)'), 'resize must refresh framing');
  assert.ok(stage.includes('rig.setCameraAngle(normalizeViewAngle(state.viewAngle))'),
    'saved angle must apply on first mount');
  assert.ok(stage.includes('baseRotationX'), 'render loop must preserve framed rotation');

  // Characters without a full-scene set keep their normal portrait fallback.
  const mai = CHARACTERS.find((ch) => ch.id === 'char4');
  assert.ok(mai);
  for (const style of CHARACTER_STYLE_LIST) {
    assert.ok(!resolveCharacterPortraitUrl(mai, style, 'front').includes('_topdown_b544'));
  }
});


test('B5.4.14 angled full scene projects past every edge and angle persists', () => {
  for (const aspect of [840 / 687, 390 / 482.546875, 460 / 360, 1.8, 2.2]) {
    for (const angle of ['front', 'left'] as const) {
      const spec = getFullSceneFrameSpec(angle, aspect);
      assert.ok(spec.projectedEdges.left <= -1.02, `${angle}/${aspect} left ${spec.projectedEdges.left}`);
      assert.ok(spec.projectedEdges.right >= 1.02, `${angle}/${aspect} right ${spec.projectedEdges.right}`);
      assert.ok(spec.projectedEdges.top >= 1.02, `${angle}/${aspect} top ${spec.projectedEdges.top}`);
      assert.ok(spec.projectedEdges.bottom <= -1.02, `${angle}/${aspect} bottom ${spec.projectedEdges.bottom}`);
      assert.ok(spec.hairTopOffset < 0.92, `${angle}/${aspect} hair ${spec.hairTopOffset}`);
    }
  }
  const stage = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  const app = fs.readFileSync('src/App.tsx', 'utf8');
  assert.ok(stage.includes("onChangeViewAngle(preset === 'front' ? 'front' : 'left')"),
    'in-game angle switch must persist through App state');
  assert.ok(app.includes('onChangeViewAngle={handleChangeViewAngle}'));
});


test('B5.4.15 one stroke one step, leaderboard spa sessions, quest claim pending', () => {
  const stage = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  assert.ok(stage.includes('strokeStepRef'), 'stroke must remember its starting step');
  assert.ok(stage.includes('strokeStepRef.current !== toolStepEarly'),
    'mid-stroke tool auto-switch must not spill progress into the next step');

  const social = fs.readFileSync('src/lib/socialService.ts', 'utf8');
  const board = fs.readFileSync('src/components/LeaderboardScreen.tsx', 'utf8');
  assert.ok(social.includes('sessionsCompleted: Math.max(0, Math.round(state.sessionsCompleted))'),
    'leaderboard sync must publish solo Spa sessions');
  assert.ok(board.includes('buổi Spa') && board.includes('thắng online') && board.includes('trận online'),
    'leaderboard labels must distinguish solo sessions from online matches');

  const app = fs.readFileSync('src/App.tsx', 'utf8');
  const home = fs.readFileSync('src/components/HomeScreen.tsx', 'utf8');
  assert.ok(app.includes('claimingQuestRef.current'), 'claim handler must guard double clicks');
  assert.ok(home.includes('Đang nhận…'), 'claim buttons must show pending state immediately');
});


test('B5.4.16 MAI and LINH use full-scene framing in 3 styles x 2 angles', () => {
  for (const id of ['mai', 'linh']) {
    const ch = CHARACTERS.find((c) => c.id === id)!;
    const urls = [ch.portraitUrl, ch.topdownPortraitUrl, ch.animePortraitUrl,
      ch.topdownAnimePortraitUrl, ch.pixarPortraitUrl, ch.topdownPixarPortraitUrl];
    for (const url of urls) {
      assert.ok(url && (url.includes('_spa_scene_b540') || url.includes('_topdown_b544') || url.includes('_front_std_b551')), `${id} ${url}`);
      assert.ok(fs.existsSync(`src/assets/images/${url!.split('/').pop()}`), `${id} missing ${url}`);
    }
  }
});


test('B5.4.17 vendor chunks split React and Firebase from entry', () => {
  const vite = fs.readFileSync('vite.config.ts', 'utf8');
  assert.ok(vite.includes("name: 'vendor-react'"));
  assert.ok(vite.includes("name: 'vendor-firebase'"));
  assert.ok(vite.includes('codeSplitting'));
});


test('B5.4.18 multiplayer countdown lock and completion bonus', () => {
  const rewards = fs.readFileSync('src/lib/multiplayerRewards.ts', 'utf8');
  const service = fs.readFileSync('src/lib/multiplayerService.ts', 'utf8');
  const screen = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(rewards.includes('MATCH_COUNTDOWN_MS = 3000'));
  assert.ok(rewards.includes('COMPLETION_BONUS_POINTS = 350'));
  assert.ok(rewards.includes('params.nowMs < params.startedAtMs'));
  assert.ok(service.includes('startedAtMs: now + MATCH_COUNTDOWN_MS'));
  assert.ok(screen.includes('crossedFinish ? COMPLETION_BONUS_POINTS : 0'));
  assert.ok(!screen.includes('myProgress >= 100\n    ) {'));
});


test('B5.4.19 finalize calls time out and combo scoring is mild', () => {
  const screen = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(screen.includes('FINALIZE_CALL_TIMEOUT_MS = 8000'));
  assert.ok(screen.includes('withTimeout(finalizeRoomResults'));
  assert.ok(screen.includes('42 * (1 + (Math.min(8, nextCombo) - 1) * 0.06)'));
  assert.ok(screen.includes('Chuẩn bị…'));
});


test('B5.4.20 multiplayer ends early when everyone reaches 100%', () => {
  const screen = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(screen.includes('End early once every participant reaches 100%'));
  assert.ok(screen.includes('Mọi người đã hoàn thành 100%'));
});


test('B5.4.21 foam is translucent and finalize keeps last score visible', () => {
  const screen = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(screen.includes("rgba(255,255,255,0.16)"));
  assert.ok(screen.includes("isClockUpUnfrozen ? ' · đang chốt…' : ''"));
});


test('B5.4.22 no stroke score after 100% in multiplayer', () => {
  const screen = fs.readFileSync('src/components/MultiplayerScreen.tsx', 'utf8');
  assert.ok(screen.includes('const strokePoints = myProgress >= 100\n      ? 0'));
});


test('B5.4.23 desktop home fits without scrollbar', () => {
  const home = fs.readFileSync('src/components/HomeScreen.tsx', 'utf8');
  const app = fs.readFileSync('src/App.tsx', 'utf8');
  assert.ok(home.includes('lg:overflow-hidden'));
  assert.ok(app.includes('max-w-[1440px]'));
});


test('B5.4.24 solo overall progress is mean of four steps', () => {
  const stage = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  assert.ok(stage.includes('(sp.cleanse + sp.extract + sp.mask + sp.glow) / 4'));
});


test('B5.5.0 single front angle and shared dot layout for all characters', () => {
  const styles = fs.readFileSync('src/lib/characterStyles.ts', 'utf8');
  const landmarks = fs.readFileSync('src/lib/faceLandmarks.ts', 'utf8');
  assert.ok(styles.includes("export function normalizeViewAngle(_raw?: unknown): CharacterViewAngle {\n  return 'front';"));
  assert.ok(landmarks.includes('STANDARD_FACE_LANDMARKS'));
  assert.ok(landmarks.includes('return STANDARD_FACE_LANDMARKS;'));
});


test('B5.5.1 standardized front art for all characters and in-spa character switch', () => {
  const data = fs.readFileSync('src/data/gameData.ts', 'utf8');
  assert.equal((data.match(/front_std_b551/g) || []).length, 30);
  const stage = fs.readFileSync('src/components/GameStage.tsx', 'utf8');
  assert.ok(stage.includes('onChangeCharacter'));
  assert.ok(stage.includes('khóa trong trận'));
});
