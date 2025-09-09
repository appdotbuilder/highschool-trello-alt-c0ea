import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable } from '../db/schema';
import { type RegisterInput, type LoginInput } from '../schema';
import { registerUser, loginUser, getCurrentUser } from '../handlers/auth';
import { eq } from 'drizzle-orm';
import { pbkdf2Sync } from 'crypto';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env['JWT_SECRET'] || 'default-secret-key';
const SALT_ROUNDS = 10000;

const testRegisterInput: RegisterInput = {
  username: 'testuser',
  email: 'test@example.com',
  password: 'password123',
  full_name: 'Test User'
};

const testLoginInput: LoginInput = {
  email: 'test@example.com',
  password: 'password123'
};

describe('auth handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  describe('registerUser', () => {
    it('should register a new user successfully', async () => {
      const result = await registerUser(testRegisterInput);

      // Verify user fields
      expect(result.username).toEqual('testuser');
      expect(result.email).toEqual('test@example.com');
      expect(result.full_name).toEqual('Test User');
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);

      // Verify password was hashed
      expect(result.password_hash).toBeDefined();
      expect(result.password_hash).not.toEqual('password123');
      
      // Verify password hash is valid
      const [salt, storedHash] = result.password_hash.split(':');
      const hash = pbkdf2Sync('password123', salt, SALT_ROUNDS, 64, 'sha256').toString('hex');
      expect(hash).toEqual(storedHash);
    });

    it('should save user to database', async () => {
      const result = await registerUser(testRegisterInput);

      // Query database to verify user was saved
      const users = await db.select()
        .from(usersTable)
        .where(eq(usersTable.id, result.id))
        .execute();

      expect(users).toHaveLength(1);
      expect(users[0].username).toEqual('testuser');
      expect(users[0].email).toEqual('test@example.com');
      expect(users[0].full_name).toEqual('Test User');
    });

    it('should handle null full_name', async () => {
      const input = {
        username: 'testuser2',
        email: 'test2@example.com',
        password: 'password123'
      };

      const result = await registerUser(input);

      expect(result.full_name).toBeNull();
    });

    it('should reject duplicate email', async () => {
      // Register first user
      await registerUser(testRegisterInput);

      // Try to register second user with same email
      const duplicateEmailInput = {
        username: 'different_user',
        email: 'test@example.com',
        password: 'password123'
      };

      await expect(registerUser(duplicateEmailInput))
        .rejects.toThrow(/email already exists/i);
    });

    it('should reject duplicate username', async () => {
      // Register first user
      await registerUser(testRegisterInput);

      // Try to register second user with same username
      const duplicateUsernameInput = {
        username: 'testuser',
        email: 'different@example.com',
        password: 'password123'
      };

      await expect(registerUser(duplicateUsernameInput))
        .rejects.toThrow(/username already exists/i);
    });
  });

  describe('loginUser', () => {
    it('should login user with correct credentials', async () => {
      // First register a user
      await registerUser(testRegisterInput);

      // Login with correct credentials
      const result = await loginUser(testLoginInput);

      // Verify user data
      expect(result.user.email).toEqual('test@example.com');
      expect(result.user.username).toEqual('testuser');
      expect(result.user.full_name).toEqual('Test User');

      // Verify token is provided
      expect(result.token).toBeDefined();
      expect(typeof result.token).toBe('string');

      // Verify token is valid JWT
      const decoded = jwt.verify(result.token, JWT_SECRET) as any;
      expect(decoded.userId).toEqual(result.user.id);
      expect(decoded.email).toEqual('test@example.com');
    });

    it('should reject login with invalid email', async () => {
      // Register a user
      await registerUser(testRegisterInput);

      // Try to login with wrong email
      const wrongEmailInput = {
        email: 'wrong@example.com',
        password: 'password123'
      };

      await expect(loginUser(wrongEmailInput))
        .rejects.toThrow(/invalid email or password/i);
    });

    it('should reject login with invalid password', async () => {
      // Register a user
      await registerUser(testRegisterInput);

      // Try to login with wrong password
      const wrongPasswordInput = {
        email: 'test@example.com',
        password: 'wrongpassword'
      };

      await expect(loginUser(wrongPasswordInput))
        .rejects.toThrow(/invalid email or password/i);
    });

    it('should reject login when user does not exist', async () => {
      // Try to login without registering any user
      await expect(loginUser(testLoginInput))
        .rejects.toThrow(/invalid email or password/i);
    });
  });

  describe('getCurrentUser', () => {
    it('should return user data for valid user ID', async () => {
      // Register a user
      const registeredUser = await registerUser(testRegisterInput);

      // Get current user
      const result = await getCurrentUser(registeredUser.id);

      expect(result.id).toEqual(registeredUser.id);
      expect(result.username).toEqual('testuser');
      expect(result.email).toEqual('test@example.com');
      expect(result.full_name).toEqual('Test User');
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should reject invalid user ID', async () => {
      const nonExistentUserId = 999;

      await expect(getCurrentUser(nonExistentUserId))
        .rejects.toThrow(/user not found/i);
    });

    it('should work after user registration and login flow', async () => {
      // Complete auth flow
      const registeredUser = await registerUser(testRegisterInput);
      const loginResult = await loginUser(testLoginInput);
      
      // Verify token contains correct user ID
      const decoded = jwt.verify(loginResult.token, JWT_SECRET) as any;
      expect(decoded.userId).toEqual(registeredUser.id);

      // Get current user using the ID from token
      const currentUser = await getCurrentUser(decoded.userId);
      
      expect(currentUser.id).toEqual(registeredUser.id);
      expect(currentUser.email).toEqual(registeredUser.email);
    });
  });
});