'use strict';

/**
 * CO-9 — services/tc/checkoutSignal.js, the in-process fan-out.
 *
 *   isolation   a signal for (tenant A, office X) reaches only subscribers of
 *               exactly that pair: never tenant B, never office Y
 *   nothing     a subscriber is called with NO argument
 *   coalescing  a burst is one delivery now plus at most one trailing delivery
 *               per second per pair; pairs coalesce independently
 *   safety      a throwing subscriber does not stop the others, and signal()
 *               never throws (bad input included)
 *   cleanup     unsubscribe is idempotent and leaves no empty entries
 */

const assert = require('node:assert/strict');
const test = require('node:test');
const { mock } = test;

const sig = require('./checkoutSignal');

test.beforeEach(() => sig.resetForTests());
test.afterEach(() => {
  mock.timers.reset();
  sig.resetForTests();
});

test('isolation: only the exact (tenant, office) pair hears its signal', () => {
  const heard = [];
  const offs = [
    sig.subscribe('carein', 'roland', () => heard.push('carein/roland')),
    sig.subscribe('carein', 'valley', () => heard.push('carein/valley')),
    sig.subscribe('acme', 'roland', () => heard.push('acme/roland')),
    sig.subscribe('acme', 'main', () => heard.push('acme/main')),
  ];
  sig.signal('carein', 'roland');
  assert.deepEqual(heard, ['carein/roland']);
  sig.signal('acme', 'main');
  assert.deepEqual(heard, ['carein/roland', 'acme/main']);
  // A pair nobody holds reaches nobody, and is no error.
  sig.signal('carein', 'main');
  sig.signal('other', 'valley');
  assert.deepEqual(heard, ['carein/roland', 'acme/main']);
  offs.forEach((u) => u());
  assert.equal(sig.totalSubscribers(), 0);
});

test('a key cannot be forged by joining a tenant and an office differently', () => {
  const heard = [];
  sig.subscribe('carein', 'roland', () => heard.push('x'));
  sig.signal('carein\u0000roland', 'x');
  sig.signal('carein\u0000', 'roland');
  assert.deepEqual(heard, []);
});

test('the subscriber is handed nothing at all', () => {
  const args = [];
  sig.subscribe('carein', 'roland', (...a) => args.push(a));
  sig.signal('carein', 'roland');
  assert.deepEqual(args, [[]]);
});

test('coalescing: a burst is one delivery now and ONE trailing delivery at the end of the second', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 1_000_000 });
  let n = 0;
  sig.subscribe('carein', 'roland', () => (n += 1));
  sig.signal('carein', 'roland');
  assert.equal(n, 1, 'the first goes out at once');
  for (let i = 0; i < 10; i += 1) sig.signal('carein', 'roland');
  assert.equal(n, 1, 'the rest wait out the window');
  mock.timers.tick(999);
  assert.equal(n, 1);
  mock.timers.tick(1);
  assert.equal(n, 2, 'ten signals inside the window became one trailing delivery');
  mock.timers.tick(5000);
  assert.equal(n, 2, 'nothing more without a new signal');
  sig.signal('carein', 'roland');
  assert.equal(n, 3, 'a signal after a quiet second goes out at once again');
});

test('coalescing is per pair: a burst in one office never delays another', () => {
  mock.timers.enable({ apis: ['setTimeout', 'Date'], now: 2_000_000 });
  const heard = [];
  sig.subscribe('carein', 'roland', () => heard.push('roland'));
  sig.subscribe('carein', 'valley', () => heard.push('valley'));
  sig.signal('carein', 'roland');
  sig.signal('carein', 'roland');
  sig.signal('carein', 'valley');
  assert.deepEqual(heard, ['roland', 'valley']);
  mock.timers.tick(1000);
  assert.deepEqual(heard, ['roland', 'valley', 'roland']);
});

test('a throwing subscriber does not stop the others; signal never throws', () => {
  const warn = console.warn;
  console.warn = () => {};
  try {
    const heard = [];
    sig.subscribe('carein', 'roland', () => {
      throw new Error('a closed socket');
    });
    sig.subscribe('carein', 'roland', () => heard.push('second'));
    assert.doesNotThrow(() => sig.signal('carein', 'roland'));
    assert.deepEqual(heard, ['second']);
    for (const bad of [[undefined, 'roland'], ['carein', null], ['', 'roland'], [{}, []]]) {
      assert.doesNotThrow(() => sig.signal(bad[0], bad[1]));
    }
    assert.deepEqual(heard, ['second'], 'bad input reaches nobody');
  } finally {
    console.warn = warn;
  }
});

test('unsubscribe is idempotent and leaves nothing behind; the same function twice is two subscriptions', () => {
  const fn = () => {};
  const a = sig.subscribe('carein', 'roland', fn);
  const b = sig.subscribe('carein', 'roland', fn);
  assert.equal(sig.subscriberCount('carein', 'roland'), 2);
  a();
  a();
  assert.equal(sig.subscriberCount('carein', 'roland'), 1);
  b();
  assert.equal(sig.subscriberCount('carein', 'roland'), 0);
  assert.equal(sig.totalSubscribers(), 0);
  assert.throws(() => sig.subscribe('', 'roland', fn), TypeError);
  assert.throws(() => sig.subscribe('carein', 'roland', null), TypeError);
});
