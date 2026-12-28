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
  CHARACTER_VIEW_ANGLES,
  pickRandomCharacterLook,
} from '../src/lib/characterStyles.ts';
import {
  createDefaultDailyLearning,
  DAILY_MISSION_CONFIGS,
  normalizeDailyLearning,
  PIGGY_WAIT_HOURS,
} from '../src/lib/dailyLearning.ts';
import {
  buildFinalResultsSnapshot,
  computeMatchRewardBreakdown,
  isCompleteFinalResults,
  makeIdempotentMatchTxId,
  makeMatchKey,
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
    buildVersion: 'B5.3.2-2026.12.28',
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

test('B5B character styles keep 3 safe styles & 4 angles with random look helper', () => {
  assert.equal(CHARACTER_STYLE_LIST.length, 3);
  assert.equal(CHARACTER_VIEW_ANGLES.length, 4);
  const look = pickRandomCharacterLook(['mai', 'minhanh']);
  assert.ok(CHARACTER_STYLE_LIST.includes(look.charStyle));
  assert.ok(CHARACTER_VIEW_ANGLES.some((a) => a.id === look.viewAngle));
});

test('B5.3.1 version, per-character safety metadata, snapshot name filter, and no auto testConnection', () => {
  assert.equal(BUILD_VERSION, 'B5.3.2-2026.12.28');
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

