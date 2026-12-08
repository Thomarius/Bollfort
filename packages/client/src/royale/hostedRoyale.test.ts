import { describe, expect, it } from 'vitest';

import {
  forgetHostedRoyale,
  keepHostedRoyale,
  keptHostedRoyale,
  serverIsHere,
} from './hostedRoyale.js';

describe('the battle royale a host left running (BATTLE_ROYALE §11.6)', () => {
  it("is the host's to keep alive only on this computer's server", () => {
    expect(serverIsHere('localhost')).toBe(true);
    expect(serverIsHere('127.0.0.1')).toBe(true);
    expect(serverIsHere('[::1]')).toBe(true);
    expect(serverIsHere('192.168.1.20')).toBe(false);
    expect(serverIsHere('bollfort.example.org')).toBe(false);
  });

  it('is kept by its code and token, and forgotten', () => {
    const items = new Map<string, string>();
    const before = globalThis.sessionStorage;
    Object.defineProperty(globalThis, 'sessionStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => items.get(k) ?? null,
        setItem: (k: string, v: string) => items.set(k, v),
      },
    });
    try {
      expect(keptHostedRoyale()).toBeNull();
      keepHostedRoyale({ code: 'ABCD', token: 'k3x9z1q' });
      expect(keptHostedRoyale()).toEqual({ code: 'ABCD', token: 'k3x9z1q' });
      forgetHostedRoyale();
      expect(keptHostedRoyale()).toBeNull();
      // Anything else under the key is nothing kept.
      items.set('bollfort.royaleHosted', 'abcd:<b>');
      expect(keptHostedRoyale()).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: before });
    }
  });
});
