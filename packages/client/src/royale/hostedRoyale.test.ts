import { describe, expect, it } from 'vitest';

import {
  forgetHostedRoyale,
  keepHostedRoyale,
  keepsLeftRoyale,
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
      keepHostedRoyale({ code: 'ABCD', token: 'k3x9z1q', host: true });
      expect(keptHostedRoyale()).toEqual({ code: 'ABCD', token: 'k3x9z1q', host: true });
      keepHostedRoyale({ code: 'ABCD', token: 'k3x9z1q', host: false });
      expect(keptHostedRoyale()).toEqual({ code: 'ABCD', token: 'k3x9z1q', host: false });
      // One kept before guests were, by a host's page still open across the update.
      items.set('bollfort.royaleHosted', 'ABCD:k3x9z1q');
      expect(keptHostedRoyale()).toEqual({ code: 'ABCD', token: 'k3x9z1q', host: true });
      forgetHostedRoyale();
      expect(keptHostedRoyale()).toBeNull();
      // Anything else under the key is nothing kept.
      items.set('bollfort.royaleHosted', 'abcd:<b>');
      expect(keptHostedRoyale()).toBeNull();
    } finally {
      Object.defineProperty(globalThis, 'sessionStorage', { configurable: true, value: before });
    }
  });

  it('is kept by a guest outside Steam, by the host where their app runs it', () => {
    // Outside Steam the room is on the page's own server, whoever left it.
    expect(keepsLeftRoyale({ steam: false, host: false, serverHere: false })).toEqual({
      keep: true,
      host: false,
    });
    expect(keepsLeftRoyale({ steam: false, host: true, serverHere: true })).toEqual({
      keep: true,
      host: true,
    });
    // A host at another machine's server leaves it in that machine's keeping, a guest's way.
    expect(keepsLeftRoyale({ steam: false, host: true, serverHere: false })).toEqual({
      keep: true,
      host: false,
    });
    // Under Steam a guest comes back by Back to the match; the host by this.
    expect(keepsLeftRoyale({ steam: true, host: false, serverHere: true })).toEqual({
      keep: false,
      host: false,
    });
    expect(keepsLeftRoyale({ steam: true, host: true, serverHere: true })).toEqual({
      keep: true,
      host: true,
    });
  });
});
