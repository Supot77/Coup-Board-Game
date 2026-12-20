import test from 'node:test';
import assert from 'node:assert/strict';
import { applyGameCommand, createInitialDeck, GameRuleError, isIdleExempt } from '../../src/core/gameEngine.ts';
import { pickChars, randomInt, shuffle } from '../../src/core/random.ts';
import { normalizeDisplayName } from '../../src/core/playerName.ts';

const card = (character, isDead = false, id = character) => ({ character, isDead, id });
function game({ turnOrder = ['a', 'b', 'c'], coins = { a: 2, b: 2, c: 2 }, hands = {} } = {}) {
  const players = {};
  const privatePlayers = {};
  for (const uid of turnOrder) {
    players[uid] = { name: uid.toUpperCase(), coins: coins[uid] ?? 2, isDead: false, influenceCount: 2, revealedCards: [] };
    privatePlayers[uid] = { cards: hands[uid] ?? [card('Duke', false, `${uid}-1`), card('Contessa', false, `${uid}-2`)], exchangeOptions: [] };
  }
  return {
    room: {
      schemaVersion: 2, status: 'playing', gameState: 'waiting_for_action', adminId: 'a',
      turnOrder, currentTurnIndex: 0, passVotes: [], pendingAction: null,
    },
    players, privatePlayers, deck: ['Captain', 'Assassin', 'Ambassador', 'Contessa'], now: 1000,
  };
}
function run(state, actor, command) {
  return applyGameCommand(state, actor, command.type === 'respond' ? { responseWindowId: state.room.responseWindowId, ...command } : command);
}

test('rejects a game action from the wrong turn', () => {
  assert.throws(() => run(game(), 'b', { type: 'action', actionName: 'Income' }), GameRuleError);
});

test('resolves Income and enforces the mandatory Coup rule at ten coins', () => {
  const state = game({ coins: { a: 9, b: 2, c: 2 } });
  run(state, 'a', { type: 'action', actionName: 'Income' });
  assert.equal(state.players.a.coins, 10);
  assert.equal(state.room.gameState, 'waiting_for_action');
  state.room.currentTurnIndex = 0;
  assert.throws(() => run(state, 'a', { type: 'action', actionName: 'Tax' }), /10 เหรียญ/);
});

test('a truthful Tax challenge replaces the proof and still resolves after the challenger discards', () => {
  const state = game({ hands: { a: [card('Duke', false, 'proof'), card('Captain', false, 'secret')] } });
  run(state, 'a', { type: 'action', actionName: 'Tax' });
  run(state, 'b', { type: 'respond', response: 'challenge' });
  assert.equal(state.room.gameState, 'waiting_for_discard');
  assert.equal(state.players.a.revealedCards.length, 0);
  assert.notEqual(state.privatePlayers.a.cards[0].character, 'Duke');
  run(state, 'b', { type: 'discard', cardIndex: 0 });
  assert.equal(state.players.a.coins, 5);
  assert.equal(state.room.gameState, 'waiting_for_action');
  assert.deepEqual(state.players.b.revealedCards, [{ slot: 0, character: 'Duke' }]);
});

test('a false action challenge makes the claimant lose influence and ends the action', () => {
  const state = game({ hands: { a: [card('Captain'), card('Ambassador')] } });
  run(state, 'a', { type: 'action', actionName: 'Tax' });
  run(state, 'b', { type: 'respond', response: 'challenge' });
  assert.equal(state.room.discardTarget, 'a');
  run(state, 'a', { type: 'discard', cardIndex: 0 });
  assert.equal(state.players.a.coins, 2);
  assert.equal(state.players.a.influenceCount, 1);
  assert.equal(state.room.gameState, 'waiting_for_action');
  assert.equal(state.room.currentTurnIndex, 1);
});

test('Assassinate charges three coins, resolves passes, and eliminates the target only after discard', () => {
  const state = game({ coins: { a: 4, b: 2, c: 2 }, hands: { b: [card('Duke'), card('Contessa')] } });
  state.players.b.influenceCount = 1;
  state.players.b.revealedCards = [{ slot: 0, character: 'Duke' }];
  state.privatePlayers.b.cards[0].isDead = true;
  run(state, 'a', { type: 'action', actionName: 'Assassinate', targetId: 'b' });
  assert.equal(state.players.a.coins, 1);
  run(state, 'b', { type: 'respond', response: 'pass' });
  run(state, 'c', { type: 'respond', response: 'pass' });
  assert.equal(state.room.gameState, 'waiting_for_discard');
  run(state, 'b', { type: 'discard', cardIndex: 1 });
  assert.equal(state.players.b.isDead, true);
  assert.equal(state.room.gameState, 'waiting_for_action');
  assert.equal(state.room.currentTurnIndex, 2);
});

test('a false block challenge discards the blocker and resumes the original action', () => {
  const state = game({ coins: { a: 2, b: 0, c: 2 }, hands: {
    a: [card('Captain'), card('Ambassador')],
    b: [card('Duke'), card('Contessa')],
  } });
  run(state, 'a', { type: 'action', actionName: 'Steal', targetId: 'b' });
  run(state, 'b', { type: 'respond', response: 'block', character: 'Captain' });
  run(state, 'c', { type: 'respond', response: 'challenge' });
  assert.equal(state.room.discardTarget, 'b');
  run(state, 'b', { type: 'discard', cardIndex: 0 });
  assert.equal(state.players.a.coins, 2);
  assert.equal(state.players.b.coins, 0);
  assert.equal(state.room.gameState, 'waiting_for_action');
});

test('exchange choices remain in the private player state and keep only the selected number', () => {
  const state = game();
  run(state, 'a', { type: 'action', actionName: 'Exchange' });
  run(state, 'b', { type: 'respond', response: 'pass' });
  run(state, 'c', { type: 'respond', response: 'pass' });
  assert.equal(state.room.gameState, 'waiting_for_exchange');
  assert.equal(state.privatePlayers.a.exchangeOptions.length, 4);
  run(state, 'a', { type: 'exchange', cardIndexes: [1, 3] });
  assert.equal(state.privatePlayers.a.cards.length, 2);
  assert.deepEqual(state.privatePlayers.a.exchangeOptions, []);
  assert.equal(state.room.gameState, 'waiting_for_action');
});

test('idle exemption follows whose decision the server is waiting for', () => {
  const state = game();
  assert.equal(isIdleExempt(state.room, 'a', state.players), false);
  assert.equal(isIdleExempt(state.room, 'b', state.players), true);
  state.room.gameState = 'waiting_for_responses';
  state.room.pendingAction = { actionName: 'Tax', sourceId: 'a', targetId: null, blockerId: null, blockCharacter: null };
  assert.equal(isIdleExempt(state.room, 'a', state.players), true);
  assert.equal(isIdleExempt(state.room, 'b', state.players), false);
  state.room.passVotes = ['b'];
  assert.equal(isIdleExempt(state.room, 'b', state.players), true);
});

test('rejects surrender after game_over so the winner cannot be wiped', () => {
  const state = game({ turnOrder: ['a', 'b'] });
  state.room.status = 'playing';
  run(state, 'b', { type: 'surrender' });
  assert.equal(state.room.gameState, 'game_over');
  assert.equal(state.room.winner, 'a');
  assert.throws(() => run(state, 'a', { type: 'surrender' }), GameRuleError);
  assert.equal(state.room.winner, 'a');
  assert.equal(state.players.a.isDead, false);
});

test('surrender preserves the resolution message when it completes a response window', () => {
  const state = game({ turnOrder: ['a', 'b', 'c'] });
  state.room.status = 'playing';
  run(state, 'a', { type: 'action', actionName: 'Tax' });
  run(state, 'b', { type: 'respond', response: 'pass' });
  run(state, 'c', { type: 'surrender' });
  assert.equal(state.players.a.coins, 5);
  assert.match(state.room.actionLog, /ยอมแพ้/);
  assert.match(state.room.actionLog, /Tax/);
});

test('CSPRNG helpers and display name sanitizer enforce invariants', () => {
  const source = ['a', 'b', 'c', 'd', 'e', 'f'];
  const mixed = shuffle(source);
  assert.deepEqual([...mixed].sort(), source);
  assert.deepEqual(source, ['a', 'b', 'c', 'd', 'e', 'f']);
  const code = pickChars('ABCDEFGHJKLMNPQRSTUVWXYZ', 8);
  assert.match(code, /^[A-HJ-NP-Z]{8}$/);
  for (let i = 0; i < 50; i++) {
    const value = randomInt(6);
    assert.ok(value >= 0 && value < 6 && Number.isInteger(value));
  }
  assert.equal(normalizeDisplayName(' \u202Eสมชาย\u200B  ใจดี\u0007 '), 'สมชาย ใจดี');
  assert.equal(normalizeDisplayName('\u200B\u202E   '), '');
});

test('Monte Carlo bot simulation preserves card conservation and avoids deadlocks across 300 matches', () => {
  const mulberry32 = seed => {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) >>> 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  };
  const legalCommands = state => {
    const alive = Object.keys(state.players).filter(id => !state.players[id].isDead);
    const phase = state.room.gameState;
    if (phase === 'waiting_for_action') {
      const actor = state.room.turnOrder[state.room.currentTurnIndex];
      const coins = state.players[actor].coins;
      const targets = alive.filter(id => id !== actor);
      const list = [];
      if (coins >= 10) return targets.map(targetId => ({ actor, command: { type: 'action', actionName: 'Coup', targetId } }));
      list.push({ actor, command: { type: 'action', actionName: 'Income' } });
      list.push({ actor, command: { type: 'action', actionName: 'ForeignAid' } });
      list.push({ actor, command: { type: 'action', actionName: 'Tax' } });
      list.push({ actor, command: { type: 'action', actionName: 'Exchange' } });
      for (const targetId of targets) {
        list.push({ actor, command: { type: 'action', actionName: 'Steal', targetId } });
        if (coins >= 3) list.push({ actor, command: { type: 'action', actionName: 'Assassinate', targetId } });
        if (coins >= 7) list.push({ actor, command: { type: 'action', actionName: 'Coup', targetId } });
      }
      return list;
    }
    if (phase === 'waiting_for_responses' || phase === 'waiting_for_block_responses') {
      const blocking = phase === 'waiting_for_block_responses';
      const pending = state.room.pendingAction;
      const excluded = blocking ? pending.blockerId : pending.sourceId;
      const list = [];
      for (const actor of alive) {
        if (actor === excluded || (state.room.passVotes ?? []).includes(actor)) continue;
        list.push({ actor, command: { type: 'respond', response: 'pass', responseWindowId: state.room.responseWindowId } });
        if (blocking || ['Tax', 'Assassinate', 'Steal', 'Exchange'].includes(pending.actionName)) {
          list.push({ actor, command: { type: 'respond', response: 'challenge', responseWindowId: state.room.responseWindowId } });
        }
        if (!blocking && pending.actionName === 'ForeignAid') {
          list.push({ actor, command: { type: 'respond', response: 'block', character: 'Duke', responseWindowId: state.room.responseWindowId } });
        }
        if (!blocking && pending.targetId === actor && pending.actionName === 'Assassinate') {
          list.push({ actor, command: { type: 'respond', response: 'block', character: 'Contessa', responseWindowId: state.room.responseWindowId } });
        }
        if (!blocking && pending.targetId === actor && pending.actionName === 'Steal') {
          list.push({ actor, command: { type: 'respond', response: 'block', character: 'Captain', responseWindowId: state.room.responseWindowId } });
          list.push({ actor, command: { type: 'respond', response: 'block', character: 'Ambassador', responseWindowId: state.room.responseWindowId } });
        }
      }
      return list;
    }
    if (phase === 'waiting_for_discard') {
      const actor = state.room.discardTarget;
      return state.privatePlayers[actor].cards
        .map((c, cardIndex) => c.isDead ? null : { actor, command: { type: 'discard', cardIndex } })
        .filter(Boolean);
    }
    if (phase === 'waiting_for_exchange') {
      const actor = state.room.turnOrder[state.room.currentTurnIndex];
      const keep = state.privatePlayers[actor].cards.filter(c => !c.isDead).length;
      const optionsLen = state.privatePlayers[actor].exchangeOptions.length;
      const cardIndexes = Array.from({ length: keep }, (_, i) => optionsLen - 1 - i);
      return [{ actor, command: { type: 'exchange', cardIndexes } }];
    }
    return [];
  };

  for (let match = 0; match < 300; match++) {
    const rng = mulberry32(1000 + match);
    const count = 2 + (match % 5);
    const deck = createInitialDeck();
    const ids = Array.from({ length: count }, (_, i) => `p${i}`);
    const players = {};
    const privatePlayers = {};
    for (const id of ids) {
      players[id] = { name: id.toUpperCase(), coins: 2, isDead: false, influenceCount: 2, revealedCards: [] };
      privatePlayers[id] = {
        cards: [card(deck.pop(), false, `${id}-0`), card(deck.pop(), false, `${id}-1`)],
        exchangeOptions: [],
      };
    }
    const state = {
      room: { schemaVersion: 3, roundId: `sim-${match}`, status: 'playing', gameState: 'waiting_for_action', adminId: ids[0], turnOrder: ids, currentTurnIndex: 0, passVotes: [], pendingAction: null },
      players, privatePlayers, deck, now: 1000,
    };
    let steps = 0;
    while (state.room.gameState !== 'game_over' && steps < 400) {
      const legal = legalCommands(state);
      assert.ok(legal.length > 0, `Deadlock at match ${match} step ${steps} phase ${state.room.gameState}`);
      const choice = legal[Math.floor(rng() * legal.length)];
      state.now += 100;
      applyGameCommand(state, choice.actor, choice.command);
      steps++;
      const totalCards = state.deck.length + ids.reduce((sum, id) => {
        const priv = state.privatePlayers[id];
        if (priv.exchangeOptions.length > 0) {
          return sum + priv.cards.filter(c => c.isDead).length + priv.exchangeOptions.length;
        }
        return sum + priv.cards.length;
      }, 0);
      assert.equal(totalCards, 15, `Card conservation violated at match ${match} step ${steps}`);
      for (const id of ids) {
        assert.ok(state.players[id].coins >= 0, `Negative coins for ${id}`);
        assert.equal(state.players[id].influenceCount, state.privatePlayers[id].cards.filter(c => !c.isDead).length);
      }
    }
    if (state.room.gameState === 'game_over') {
      assert.ok(state.room.winner && !state.players[state.room.winner].isDead);
    }
  }
});
