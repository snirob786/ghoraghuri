import { describe, expect, it } from 'vitest';
import { canChange, deletePatch, roleOf, statusFor } from './rules';

const m = (id: string, userId: string | null, extra: Partial<{ isOwner: boolean; isPotHolder: boolean; removed: boolean }> = {}) => ({
  id, userId, isOwner: false, isPotHolder: false, removed: false, ...extra,
});
const members = [m('mo', 'u-owner', { isOwner: true }), m('mt', 'u-treasurer', { isPotHolder: true }), m('mm', 'u-member'), m('mx', 'u-left', { removed: true })];

describe('who I am in a trip', () => {
  it('finds the owner, a treasurer and a plain member', () => {
    expect(roleOf(members, 'u-owner')).toEqual({ meId: 'mo', isOwner: true, runsMoney: true });
    expect(roleOf(members, 'u-treasurer')).toEqual({ meId: 'mt', isOwner: false, runsMoney: true });
    expect(roleOf(members, 'u-member')).toEqual({ meId: 'mm', isOwner: false, runsMoney: false });
  });

  it('gives no role to a removed person or someone not in the trip (the admin only looks)', () => {
    expect(roleOf(members, 'u-left')).toEqual({ meId: null, isOwner: false, runsMoney: false });
    expect(roleOf(members, 'u-admin')).toEqual({ meId: null, isOwner: false, runsMoney: false });
  });
});

describe('waiting for a treasurer', () => {
  it('a member\'s tour entry waits, new or edited', () => {
    expect(statusFor({ runsMoney: false, personal: false })).toBe('waiting');
  });
  it('a personal expense counts straight away', () => {
    expect(statusFor({ runsMoney: false, personal: true })).toBe('approved');
  });
  it('the owner\'s and a treasurer\'s entries never wait', () => {
    expect(statusFor({ runsMoney: true, personal: false })).toBe('approved');
  });
});

describe('who may change an entry', () => {
  const owner = roleOf(members, 'u-owner');
  const member = roleOf(members, 'u-member');
  it('the owner or a treasurer changes anything', () => {
    expect(canChange(owner, 'u-member', 'u-owner')).toBe(true);
  });
  it('a member changes only what they added', () => {
    expect(canChange(member, 'u-member', 'u-member')).toBe(true);
    expect(canChange(member, 'u-owner', 'u-member')).toBe(false);
    expect(canChange(member, null, 'u-member')).toBe(false);
  });
  it('someone outside the trip changes nothing, even their own old entries', () => {
    expect(canChange(roleOf(members, 'u-left'), 'u-left', 'u-left')).toBe(false);
  });
});

describe('deleting and rejecting', () => {
  it('the owner or a treasurer just marks it deleted', () => {
    expect(deletePatch({ runsMoney: true, personal: false }, 'now')).toEqual({ deleted_at: 'now', updated_at: 'now' });
  });
  it('a member deleting a tour entry also sends it to waiting, as the rules require of every member write', () => {
    expect(deletePatch({ runsMoney: false, personal: false }, 'now')).toEqual({ deleted_at: 'now', updated_at: 'now', status: 'waiting' });
  });
  it('a member deleting their personal expense leaves its status alone', () => {
    expect(deletePatch({ runsMoney: false, personal: true }, 'now')).toEqual({ deleted_at: 'now', updated_at: 'now' });
  });
});
