import { describe, expect, it } from '@jest/globals';
import mongoose from 'mongoose';
import { User } from '../../src/models/User.js';

describe('User Model Database Validation', () => {
  it('should successfully create a valid user', async () => {
    const userData = {
      email: 'test@example.com',
      passwordHash: 'somehashedstring',
      displayName: 'Test User',
    };

    const user = new User(userData);
    const savedUser = await user.save();

    expect(savedUser._id).toBeDefined();
    expect(savedUser.email).toBe(userData.email);
    expect(savedUser.displayName).toBe(userData.displayName);
    expect(savedUser.passwordHash).toBe(userData.passwordHash);
  });

  it('should fail when email is missing', async () => {
    const userData = {
      passwordHash: 'somehashedstring',
      displayName: 'Test User',
    };
    const user = new User(userData);
    await expect(user.save()).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it('should fail when email is invalid format', async () => {
    const userData = {
      email: 'not-an-email',
      passwordHash: 'somehashedstring',
      displayName: 'Test User',
    };
    const user = new User(userData);
    await expect(user.save()).rejects.toThrow(mongoose.Error.ValidationError);
  });

  it('should fail when a duplicate email is saved', async () => {
    const userData = {
      email: 'duplicate@example.com',
      passwordHash: 'somehashedstring',
      displayName: 'Test User 1',
    };
    const user1 = new User(userData);
    await user1.save();

    const user2 = new User({ ...userData, displayName: 'Test User 2' });
    await expect(user2.save()).rejects.toThrow(/E11000 duplicate key error/);
  });
});
