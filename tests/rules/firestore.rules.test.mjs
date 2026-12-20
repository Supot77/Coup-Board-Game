import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import {
  collection, deleteDoc, deleteField, doc, getDoc, getDocs, serverTimestamp, setDoc, updateDoc, writeBatch,
} from 'firebase/firestore';

const projectId = 'demo-coup-rules';
let env;
const staleAt = new Date(Date.now() - 31 * 60 * 1000);

before(async () => {
  env = await initializeTestEnvironment({
    projectId,
    firestore: { rules: await readFile(new URL('../../firestore.rules', import.meta.url), 'utf8') },
  });
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const publicPlayer = { name: 'Player', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'male', isReady: false };
    await setDoc(doc(db, 'rooms/GAMEPLAY'), {
      schemaVersion: 3, status: 'playing', gameState: 'waiting_for_action', adminId: 'host', cleanupStarted: false,
      lastActivityAt: new Date(), turnOrder: ['host', 'guest'], currentTurnIndex: 0,
    });
    await setDoc(doc(db, 'roomInvites/GAMEPLAY'), { schemaVersion: 3, status: 'playing', playerCount: 2 });
    await setDoc(doc(db, 'rooms/GAMEPLAY/players/host'), { ...publicPlayer, name: 'Host' });
    await setDoc(doc(db, 'rooms/GAMEPLAY/players/guest'), { ...publicPlayer, name: 'Guest' });
    await setDoc(doc(db, 'rooms/GAMEPLAY/privatePlayers/host'), { cards: [{ character: 'Duke', isDead: false }], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/GAMEPLAY/privatePlayers/guest'), { cards: [{ character: 'Assassin', isDead: false }], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/GAMEPLAY/internal/state'), { deck: ['Contessa'] });

    await setDoc(doc(db, 'rooms/BCDEFGHJ'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false, lastActivityAt: new Date(),
    });
    await setDoc(doc(db, 'roomInvites/BCDEFGHJ'), { schemaVersion: 3, status: 'lobby', playerCount: 1 });
    await setDoc(doc(db, 'rooms/BCDEFGHJ/players/host'), { ...publicPlayer, name: 'Host' });
    await setDoc(doc(db, 'rooms/BCDEFGHJ/privatePlayers/host'), { cards: [], exchangeOptions: [] });

    await setDoc(doc(db, 'rooms/STALELBB'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false, lastActivityAt: staleAt,
    });
    await setDoc(doc(db, 'roomInvites/STALELBB'), { schemaVersion: 3, status: 'lobby', playerCount: 1 });
    await setDoc(doc(db, 'rooms/STALELBB/players/guest'), { ...publicPlayer, name: 'Guest' });
    await setDoc(doc(db, 'rooms/STALELBB/privatePlayers/guest'), { cards: [], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/STALELBB/internal/state'), { deck: [] });

    await setDoc(doc(db, 'rooms/OLDROOM1'), { schemaVersion: 2, status: 'lobby' });
    await setDoc(doc(db, 'rooms/OLDROOM1/players/guest'), { name: 'Legacy' });
    await setDoc(doc(db, 'rooms/GAMEPLAY/commands/guest-pending'), {
      actorUid: 'guest', payload: { type: 'action', actionName: 'Income' }, createdAt: new Date(),
    });
  });
});

after(async () => { await env?.cleanup(); });

test('blocks unauthenticated users, nonmembers, legacy rooms, and invite enumeration', async () => {
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'rooms/GAMEPLAY')));
  const outsider = env.authenticatedContext('outsider').firestore();
  await assertFails(getDoc(doc(outsider, 'rooms/GAMEPLAY')));
  await assertFails(getDoc(doc(env.authenticatedContext('guest').firestore(), 'rooms/OLDROOM1')));
  await assertSucceeds(getDoc(doc(outsider, 'roomInvites/GAMEPLAY')));
  await assertFails(getDocs(collection(outsider, 'roomInvites')));
});

test('members read the public room and roster while private cards remain owner-only except for the host', async () => {
  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  await assertSucceeds(getDoc(doc(guest, 'rooms/GAMEPLAY')));
  assert.equal((await assertSucceeds(getDocs(collection(guest, 'rooms/GAMEPLAY/players')))).size, 2);
  await assertSucceeds(getDoc(doc(guest, 'rooms/GAMEPLAY/privatePlayers/guest')));
  await assertFails(getDoc(doc(guest, 'rooms/GAMEPLAY/privatePlayers/host')));
  await assertSucceeds(getDoc(doc(host, 'rooms/GAMEPLAY/privatePlayers/guest')));
  await assertFails(getDocs(collection(guest, 'rooms/GAMEPLAY/privatePlayers')));
  await assertFails(getDoc(doc(guest, 'rooms/GAMEPLAY/internal/state')));
  await assertSucceeds(getDoc(doc(host, 'rooms/GAMEPLAY/internal/state')));
});

test('join atomically adds one member and rejects writes that bypass membership or the six-player cap', async () => {
  const guest = env.authenticatedContext('guest').firestore();
  const joinBatch = writeBatch(guest);
  joinBatch.update(doc(guest, 'roomInvites/BCDEFGHJ'), { playerCount: 2 });
  joinBatch.set(doc(guest, 'rooms/BCDEFGHJ/players/guest'), {
    name: 'Guest', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'female', isReady: false,
  });
  joinBatch.set(doc(guest, 'rooms/BCDEFGHJ/privatePlayers/guest'), { cards: [], exchangeOptions: [] });
  await assertSucceeds(joinBatch.commit());
  await assertSucceeds(getDoc(doc(guest, 'rooms/BCDEFGHJ')));

  await assertFails(updateDoc(doc(guest, 'rooms/GAMEPLAY/players/guest'), { coins: 500 }));
  const fullRoom = env.authenticatedContext('outsider').firestore();
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'rooms/FULLROOM'), { schemaVersion: 3, status: 'lobby', adminId: 'host', cleanupStarted: false });
    await setDoc(doc(db, 'roomInvites/FULLROOM'), { schemaVersion: 3, status: 'lobby', playerCount: 6 });
  });
  const fullBatch = writeBatch(fullRoom);
  fullBatch.update(doc(fullRoom, 'roomInvites/FULLROOM'), { playerCount: 7 });
  fullBatch.set(doc(fullRoom, 'rooms/FULLROOM/players/outsider'), {
    name: 'Outsider', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'male', isReady: false,
  });
  fullBatch.set(doc(fullRoom, 'rooms/FULLROOM/privatePlayers/outsider'), { cards: [], exchangeOptions: [] });
  await assertFails(fullBatch.commit());
});

test('a lobby member can change only their own readiness, never after the game starts', async () => {
  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  const outsider = env.authenticatedContext('outsider').firestore();
  await assertSucceeds(updateDoc(doc(host, 'rooms/BCDEFGHJ/players/host'), { isReady: true }));
  await assertSucceeds(updateDoc(doc(guest, 'rooms/BCDEFGHJ/players/guest'), { isReady: true }));
  await assertSucceeds(updateDoc(doc(guest, 'rooms/BCDEFGHJ/players/guest'), { isReady: false }));
  await assertFails(updateDoc(doc(host, 'rooms/BCDEFGHJ/players/guest'), { isReady: true }));
  await assertFails(updateDoc(doc(host, 'rooms/GAMEPLAY/players/guest'), { isReady: true }));
  await assertFails(updateDoc(doc(host, 'rooms/GAMEPLAY/players/host'), { isReady: true }));
  await assertFails(updateDoc(doc(guest, 'rooms/BCDEFGHJ/players/host'), { isReady: true }));
  await assertFails(updateDoc(doc(outsider, 'rooms/BCDEFGHJ/players/host'), { isReady: true }));
  await assertFails(updateDoc(doc(host, 'rooms/BCDEFGHJ/players/host'), { isReady: true, coins: 99 }));
  await assertFails(updateDoc(doc(host, 'rooms/BCDEFGHJ/players/host'), { name: 'Changed' }));
  await assertFails(updateDoc(doc(guest, 'rooms/GAMEPLAY/players/guest'), { isReady: true }));
});

test('only the lobby owner can set an allowed response duration; it freezes during play', async () => {
  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  const outsider = env.authenticatedContext('outsider').firestore();
  const path = 'rooms/BCDEFGHJ';
  for (const seconds of [15, 30, 45, 60]) {
    await assertSucceeds(updateDoc(doc(host, path), { responseTimeoutSeconds: seconds }));
    assert.equal((await getDoc(doc(guest, path))).data().responseTimeoutSeconds, seconds);
  }
  for (const invalid of [0, -1, 16, 120, 30.5, '30', null]) {
    await assertFails(updateDoc(doc(host, path), { responseTimeoutSeconds: invalid }));
  }
  await assertFails(updateDoc(doc(guest, path), { responseTimeoutSeconds: 30 }));
  await assertFails(updateDoc(doc(outsider, path), { responseTimeoutSeconds: 30 }));
  await assertFails(updateDoc(doc(host, path), { status: 'playing', responseTimeoutSeconds: 30 }));
  await assertSucceeds(updateDoc(doc(host, path), { status: 'playing' }));
  await assertFails(updateDoc(doc(host, path), { responseTimeoutSeconds: 30 }));
  await assertFails(updateDoc(doc(host, path), { responseTimeoutSeconds: deleteField() }));
  await assertSucceeds(updateDoc(doc(host, path), { status: 'lobby' }));
});

test('only the author can read a pending result before the host creates it', async () => {
  const guest = env.authenticatedContext('guest').firestore();
  const outsider = env.authenticatedContext('outsider').firestore();
  const pending = await assertSucceeds(getDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/guest-pending')));
  assert.equal(pending.exists(), false);
  await assertFails(getDoc(doc(outsider, 'rooms/GAMEPLAY/commandResults/guest-pending')));
  await assertFails(getDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/unknown')));
  await assertFails(getDocs(collection(guest, 'rooms/GAMEPLAY/commandResults')));
  await env.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'rooms/GAMEPLAY/commands/host-pending'), {
      actorUid: 'host', payload: { type: 'action', actionName: 'Income' }, createdAt: new Date(),
    });
    await setDoc(doc(context.firestore(), 'rooms/GAMEPLAY/commandResults/host-done'), {
      actorUid: 'host', ok: true, message: 'done', completedAt: new Date(),
    });
  });
  await assertFails(getDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/host-pending')));
  await assertFails(getDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/host-done')));
});

test('members can submit only their own immutable command; only the room host can write a result', async () => {
  const guest = env.authenticatedContext('guest').firestore();
  await assertSucceeds(setDoc(doc(guest, 'rooms/GAMEPLAY/commands/new-command'), {
    actorUid: 'guest', payload: { type: 'action', actionName: 'Income' }, createdAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(guest, 'rooms/GAMEPLAY/commands/forged-command'), {
    actorUid: 'host', payload: { type: 'action', actionName: 'Income' }, createdAt: serverTimestamp(),
  }));
  await assertFails(updateDoc(doc(guest, 'rooms/GAMEPLAY/players/guest'), { coins: 50 }));
  await assertFails(setDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/guest-pending'), {
    actorUid: 'guest', ok: true, message: 'done', completedAt: serverTimestamp(),
  }));
  const host = env.authenticatedContext('host').firestore();
  const completeCommand = writeBatch(host);
  completeCommand.set(doc(host, 'rooms/GAMEPLAY/commandResults/guest-pending'), {
    actorUid: 'guest', ok: true, message: 'done', completedAt: serverTimestamp(),
  });
  completeCommand.delete(doc(host, 'rooms/GAMEPLAY/commands/guest-pending'));
  await assertSucceeds(completeCommand.commit());
  await assertSucceeds(getDoc(doc(guest, 'rooms/GAMEPLAY/commandResults/guest-pending')));
  await assertSucceeds(updateDoc(doc(host, 'rooms/GAMEPLAY/players/guest'), { coins: 500 }));
});

test('stale lobby members can mark cleanup and finish deletion in a separate batch', async () => {
  const guest = env.authenticatedContext('guest').firestore();
  const close = writeBatch(guest);
  close.update(doc(guest, 'rooms/STALELBB'), { cleanupStarted: true });
  close.update(doc(guest, 'roomInvites/STALELBB'), { status: 'closed' });
  close.set(doc(guest, 'rooms/STALELBB/cleanupMarkers/guest'), { createdAt: serverTimestamp() });
  await assertSucceeds(close.commit());

  const cleanup = writeBatch(guest);
  cleanup.delete(doc(guest, 'rooms/STALELBB/players/guest'));
  cleanup.delete(doc(guest, 'rooms/STALELBB/privatePlayers/guest'));
  cleanup.delete(doc(guest, 'rooms/STALELBB/internal/state'));
  cleanup.delete(doc(guest, 'roomInvites/STALELBB'));
  cleanup.delete(doc(guest, 'rooms/STALELBB/cleanupMarkers/guest'));
  cleanup.delete(doc(guest, 'rooms/STALELBB'));
  await assertSucceeds(cleanup.commit());
  await assertFails(getDoc(doc(guest, 'rooms/STALELBB')));
});


test('public events are member-readable, host-created, immutable and reject private payload fields', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    await setDoc(doc(db, 'rooms/EVENTLOG'), { schemaVersion: 3, status: 'playing', adminId: 'host', cleanupStarted: false, roundId: 'round-1', eventSequence: 0 });
    for (const id of ['host', 'guest']) await setDoc(doc(db, `rooms/EVENTLOG/players/${id}`), { name: id });
  });
  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  const outsider = env.authenticatedContext('outsider').firestore();
  const payload = { roundId: 'round-1', sequence: 1, turnNumber: 1, actionId: '', kind: 'action', actorId: 'host', actorName: 'Host', sourceId: 'host', targetId: null, targetName: null, actionName: 'Income', claimedRole: null, challengeSucceeded: null,
    outcome: 'Host receives one coin', at: serverTimestamp(), coinChanges: [{ playerId: 'host', playerName: 'Host', before: 2, after: 3 }], influenceChanges: [] };
  const addEvent = async (id, data) => {
    const batch = writeBatch(host);
    batch.update(doc(host, 'rooms/EVENTLOG'), { eventSequence: data.sequence });
    batch.set(doc(host, `rooms/EVENTLOG/events/${id}`), data);
    await batch.commit();
  };
  await assertSucceeds(addEvent('event-1', { ...payload, sequence: 1 }));
  await assertSucceeds(addEvent('transfer', { ...payload, sequence: 2, actionName: 'Steal',
    coinChanges: [{ playerId: 'host', playerName: 'Host', before: 2, after: 4 }, { playerId: 'guest', playerName: 'Guest', before: 2, after: 0 }] }));
  await assertSucceeds(addEvent('reveal', { ...payload, sequence: 3, actionName: 'Assassinate', coinChanges: [],
    influenceChanges: [{ playerId: 'guest', playerName: 'Guest', before: 2, after: 1, revealed: ['Duke'] }] }));
  await assertFails(addEvent('replayed-seq', { ...payload, sequence: 3 }));
  await assertFails(addEvent('skipped-seq', { ...payload, sequence: 5 }));
  await assertSucceeds(getDocs(collection(guest, 'rooms/EVENTLOG/events')));
  await assertFails(getDocs(collection(outsider, 'rooms/EVENTLOG/events')));
  await assertFails(setDoc(doc(guest, 'rooms/EVENTLOG/events/forged'), { ...payload, sequence: 4 }));
  await assertFails(updateDoc(doc(host, 'rooms/EVENTLOG/events/event-1'), { outcome: 'replacement' }));
  await assertFails(addEvent('private', { ...payload, sequence: 4, cards: ['Duke'] }));
  await assertFails(addEvent('private-nested', { ...payload, sequence: 4, coinChanges: [{ playerId: 'host', playerName: 'Host', before: 2, after: 3, cards: ['Duke'] }] }));
  await assertFails(setDoc(doc(guest, 'rooms/EVENTLOG/commands/expire'), { actorUid: 'guest', createdAt: serverTimestamp(), payload: { type: 'expireResponses', responseWindowId: 'round-1:1' } }));
});

test('lobby members, joiners, and hosts cannot backdate or delete lastActivityAt or corrupt cleanup writes', async () => {
  const past = new Date(Date.now() - 31 * 60 * 1000);
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const publicPlayer = { name: 'Player', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'male', isReady: false };
    await setDoc(doc(db, 'rooms/TMELOCKA'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false,
      lastActivityAt: new Date(), expiresAt: new Date(Date.now() + 30 * 60 * 1000),
    });
    await setDoc(doc(db, 'roomInvites/TMELOCKA'), { schemaVersion: 3, status: 'lobby', playerCount: 2 });
    await setDoc(doc(db, 'rooms/TMELOCKA/players/host'), { ...publicPlayer, name: 'Host' });
    await setDoc(doc(db, 'rooms/TMELOCKA/players/guest'), { ...publicPlayer, name: 'Guest' });
    await setDoc(doc(db, 'rooms/TMELOCKA/privatePlayers/host'), { cards: [], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/TMELOCKA/privatePlayers/guest'), { cards: [], exchangeOptions: [] });

    await setDoc(doc(db, 'rooms/STALEMKR'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false,
      lastActivityAt: past,
    });
    await setDoc(doc(db, 'roomInvites/STALEMKR'), { schemaVersion: 3, status: 'lobby', playerCount: 1 });
    await setDoc(doc(db, 'rooms/STALEMKR/players/guest'), { ...publicPlayer, name: 'Guest' });
  });

  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  const joiner = env.authenticatedContext('joiner').firestore();

  // Backdating, deleting, or corrupting activity timestamps is blocked for every role.
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { lastActivityAt: past }));
  await assertFails(updateDoc(doc(host, 'rooms/TMELOCKA'), { lastActivityAt: past }));
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { lastActivityAt: deleteField() }));
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { lastActivityAt: 'invalid' }));
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { expiresAt: 'invalid' }));
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { expiresAt: deleteField() }));

  // Forging lastActivityAt inside a join batch is rejected.
  const badJoin = writeBatch(joiner);
  badJoin.update(doc(joiner, 'roomInvites/TMELOCKA'), { playerCount: 3 });
  badJoin.set(doc(joiner, 'rooms/TMELOCKA/players/joiner'), {
    name: 'Joiner', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'female', isReady: false,
  });
  badJoin.set(doc(joiner, 'rooms/TMELOCKA/privatePlayers/joiner'), { cards: [], exchangeOptions: [] });
  badJoin.update(doc(joiner, 'rooms/TMELOCKA'), { lastActivityAt: past, expiresAt: past });
  await assertFails(badJoin.commit());

  // Instant cleanup must fail because lastActivityAt is still fresh.
  await assertFails(updateDoc(doc(guest, 'rooms/TMELOCKA'), { cleanupStarted: true }));
  await assertSucceeds(updateDoc(doc(guest, 'rooms/TMELOCKA'), { lastActivityAt: serverTimestamp(), expiresAt: new Date(Date.now() + 30 * 60 * 1000) }));

  // Legitimate serverTimestamp join still succeeds.
  const goodJoin = writeBatch(joiner);
  goodJoin.update(doc(joiner, 'roomInvites/TMELOCKA'), { playerCount: 3 });
  goodJoin.set(doc(joiner, 'rooms/TMELOCKA/players/joiner'), {
    name: 'Joiner', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'female', isReady: false,
  });
  goodJoin.set(doc(joiner, 'rooms/TMELOCKA/privatePlayers/joiner'), { cards: [], exchangeOptions: [] });
  goodJoin.update(doc(joiner, 'rooms/TMELOCKA'), { lastActivityAt: serverTimestamp(), expiresAt: new Date(Date.now() + 30 * 60 * 1000) });
  await assertSucceeds(goodJoin.commit());

  // Idle invite close requires cleanupStarted, unchanged schemaVersion, and no extra fields.
  await assertFails(updateDoc(doc(guest, 'roomInvites/STALEMKR'), { status: 'closed' }));
  const badSchemaClose = writeBatch(guest);
  badSchemaClose.update(doc(guest, 'rooms/STALEMKR'), { cleanupStarted: true });
  badSchemaClose.update(doc(guest, 'roomInvites/STALEMKR'), { status: 'closed', schemaVersion: 2 });
  await assertFails(badSchemaClose.commit());

  const extraFieldClose = writeBatch(guest);
  extraFieldClose.update(doc(guest, 'rooms/STALEMKR'), { cleanupStarted: true });
  extraFieldClose.update(doc(guest, 'roomInvites/STALEMKR'), { status: 'closed', extra: 'junk' });
  await assertFails(extraFieldClose.commit());

  // Cleanup markers accept only createdAt == request.time.
  await assertFails(setDoc(doc(guest, 'rooms/STALEMKR/cleanupMarkers/guest'), { createdAt: past }));
  await assertFails(setDoc(doc(guest, 'rooms/STALEMKR/cleanupMarkers/guest'), { createdAt: serverTimestamp(), extra: true }));
  await assertSucceeds(setDoc(doc(guest, 'rooms/STALEMKR/cleanupMarkers/guest'), { createdAt: serverTimestamp() }));
});

test('lobby join/leave/kick stay coupled and command/result/private/internal/event payloads are bounded', async () => {
  await env.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    const publicPlayer = { name: 'Player', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'male', isReady: false };
    await setDoc(doc(db, 'rooms/COUPLEAA'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false,
      lastActivityAt: new Date(),
    });
    await setDoc(doc(db, 'roomInvites/COUPLEAA'), { schemaVersion: 3, status: 'lobby', playerCount: 2 });
    await setDoc(doc(db, 'rooms/COUPLEAA/players/host'), { ...publicPlayer, name: 'Host' });
    await setDoc(doc(db, 'rooms/COUPLEAA/players/guest'), { ...publicPlayer, name: 'Guest' });
    await setDoc(doc(db, 'rooms/COUPLEAA/privatePlayers/host'), { cards: [], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/COUPLEAA/privatePlayers/guest'), { cards: [], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/COUPLEAA/internal/state'), { deck: [] });

    await setDoc(doc(db, 'rooms/SOLOLBBY'), {
      schemaVersion: 3, status: 'lobby', gameState: 'lobby', adminId: 'host', cleanupStarted: false,
      lastActivityAt: new Date(),
    });
    await setDoc(doc(db, 'roomInvites/SOLOLBBY'), { schemaVersion: 3, status: 'lobby', playerCount: 1 });
    await setDoc(doc(db, 'rooms/SOLOLBBY/players/host'), { ...publicPlayer, name: 'Host' });

    await setDoc(doc(db, 'rooms/PLAYBNDS'), {
      schemaVersion: 3, status: 'playing', gameState: 'waiting_for_responses', adminId: 'host', cleanupStarted: false,
      roundId: 'r1', eventSequence: 1, lastActivityAt: new Date(),
    });
    await setDoc(doc(db, 'roomInvites/PLAYBNDS'), { schemaVersion: 3, status: 'playing', playerCount: 3 });
    await setDoc(doc(db, 'rooms/PLAYBNDS/players/host'), { ...publicPlayer, name: 'Host', isDead: true, influenceCount: 0 });
    await setDoc(doc(db, 'rooms/PLAYBNDS/players/deadguest'), { ...publicPlayer, name: 'DeadGuest', isDead: true, influenceCount: 0 });
    await setDoc(doc(db, 'rooms/PLAYBNDS/players/aliveguest'), { ...publicPlayer, name: 'AliveGuest' });
    await setDoc(doc(db, 'rooms/PLAYBNDS/privatePlayers/aliveguest'), { cards: [], exchangeOptions: [] });
    await setDoc(doc(db, 'rooms/PLAYBNDS/internal/state'), { deck: ['Duke'] });
    await setDoc(doc(db, 'rooms/PLAYBNDS/commands/valid-cmd'), {
      actorUid: 'aliveguest', payload: { type: 'action', actionName: 'Income' }, createdAt: new Date(),
    });
  });

  const host = env.authenticatedContext('host').firestore();
  const guest = env.authenticatedContext('guest').firestore();
  const newcomer = env.authenticatedContext('newcomer').firestore();
  const deadGuest = env.authenticatedContext('deadguest').firestore();
  const aliveGuest = env.authenticatedContext('aliveguest').firestore();

  // Join without privatePlayers is rejected.
  const noPrivateJoin = writeBatch(newcomer);
  noPrivateJoin.update(doc(newcomer, 'roomInvites/COUPLEAA'), { playerCount: 3 });
  noPrivateJoin.set(doc(newcomer, 'rooms/COUPLEAA/players/newcomer'), {
    name: 'New', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'female', isReady: false,
  });
  await assertFails(noPrivateJoin.commit());

  // Mutating schemaVersion on invite join or desyncing invite status is rejected.
  const badSchemaJoin = writeBatch(newcomer);
  badSchemaJoin.update(doc(newcomer, 'roomInvites/COUPLEAA'), { playerCount: 3, schemaVersion: 2 });
  badSchemaJoin.set(doc(newcomer, 'rooms/COUPLEAA/players/newcomer'), {
    name: 'New', coins: 2, isDead: false, influenceCount: 2, revealedCards: [], avatarId: 'female', isReady: false,
  });
  badSchemaJoin.set(doc(newcomer, 'rooms/COUPLEAA/privatePlayers/newcomer'), { cards: [], exchangeOptions: [] });
  await assertFails(badSchemaJoin.commit());
  await assertFails(updateDoc(doc(host, 'roomInvites/COUPLEAA'), { status: 'playing' }));

  // Solo host cannot underflow playerCount via kick branch; host cannot delete invite during play.
  await assertFails(updateDoc(doc(host, 'roomInvites/SOLOLBBY'), { playerCount: 0 }));
  await assertFails(deleteDoc(doc(host, 'roomInvites/PLAYBNDS')));

  // Uncoupled player/private deletes and host self-delete without transfer are rejected.
  await assertFails(deleteDoc(doc(guest, 'rooms/COUPLEAA/players/guest')));
  await assertFails(deleteDoc(doc(guest, 'rooms/COUPLEAA/privatePlayers/guest')));
  const orphanHostLeave = writeBatch(host);
  orphanHostLeave.delete(doc(host, 'rooms/COUPLEAA/players/host'));
  orphanHostLeave.delete(doc(host, 'rooms/COUPLEAA/privatePlayers/host'));
  orphanHostLeave.update(doc(host, 'roomInvites/COUPLEAA'), { playerCount: 1 });
  await assertFails(orphanHostLeave.commit());

  // Coupled member leave still succeeds.
  const cleanLeave = writeBatch(guest);
  cleanLeave.delete(doc(guest, 'rooms/COUPLEAA/players/guest'));
  cleanLeave.delete(doc(guest, 'rooms/COUPLEAA/privatePlayers/guest'));
  cleanLeave.update(doc(guest, 'roomInvites/COUPLEAA'), { playerCount: 1 });
  await assertSucceeds(cleanLeave.commit());

  // Internal/private bounds and doc restriction.
  await assertFails(setDoc(doc(host, 'rooms/PLAYBNDS/internal/junk'), { deck: [] }));
  await assertFails(updateDoc(doc(host, 'rooms/PLAYBNDS/internal/state'), { deck: Array(16).fill('Duke') }));
  await assertFails(updateDoc(doc(host, 'rooms/PLAYBNDS/privatePlayers/aliveguest'), { cards: Array(5).fill({}), exchangeOptions: [] }));
  await assertFails(updateDoc(doc(host, 'rooms/PLAYBNDS/privatePlayers/aliveguest'), { cards: [], exchangeOptions: [], extra: 1 }));

  // Command payload schema and dead-player guard (dead host may still expireResponses).
  await assertFails(setDoc(doc(aliveGuest, 'rooms/PLAYBNDS/commands/junk-key'), {
    actorUid: 'aliveguest', createdAt: serverTimestamp(), payload: { type: 'action', actionName: 'Income', junk: 'x'.repeat(100) },
  }));
  await assertFails(setDoc(doc(aliveGuest, 'rooms/PLAYBNDS/commands/bad-discard'), {
    actorUid: 'aliveguest', createdAt: serverTimestamp(), payload: { type: 'discard', cardIndex: 99 },
  }));
  await assertFails(setDoc(doc(deadGuest, 'rooms/PLAYBNDS/commands/dead-action'), {
    actorUid: 'deadguest', createdAt: serverTimestamp(), payload: { type: 'action', actionName: 'Income' },
  }));
  await assertFails(setDoc(doc(host, 'rooms/PLAYBNDS/commands/dead-host-act'), {
    actorUid: 'host', createdAt: serverTimestamp(), payload: { type: 'action', actionName: 'Income' },
  }));
  await assertSucceeds(setDoc(doc(host, 'rooms/PLAYBNDS/commands/dead-host-exp'), {
    actorUid: 'host', createdAt: serverTimestamp(), payload: { type: 'expireResponses', responseWindowId: 'r1:1' },
  }));

  // Result message size cap, missing command check, and event name size cap.
  await assertFails(setDoc(doc(host, 'rooms/PLAYBNDS/commandResults/valid-cmd'), {
    actorUid: 'aliveguest', ok: true, message: 'x'.repeat(501), completedAt: serverTimestamp(),
  }));
  await assertFails(setDoc(doc(host, 'rooms/PLAYBNDS/commandResults/no-such-cmd'), {
    actorUid: 'aliveguest', ok: true, message: 'ok', completedAt: serverTimestamp(),
  }));
  const longEvent = writeBatch(host);
  longEvent.update(doc(host, 'rooms/PLAYBNDS'), { eventSequence: 2 });
  longEvent.set(doc(host, 'rooms/PLAYBNDS/events/too-long'), {
    roundId: 'r1', sequence: 2, turnNumber: 1, actionId: '', kind: 'action',
    actorId: 'aliveguest', actorName: 'a'.repeat(201), sourceId: 'aliveguest', targetId: null, targetName: null,
    actionName: 'Income', claimedRole: null, challengeSucceeded: null, outcome: 'ok',
    at: serverTimestamp(), coinChanges: [], influenceChanges: [],
  });
  await assertFails(longEvent.commit());
});
