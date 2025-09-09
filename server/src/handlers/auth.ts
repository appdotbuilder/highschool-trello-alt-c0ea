import { db } from '../db';
import { usersTable } from '../db/schema';
import { type RegisterInput, type LoginInput, type User } from '../schema';
import { eq } from 'drizzle-orm';
import { createHash, randomBytes, pbkdf2Sync } from 'crypto';
import jwt from 'jsonwebtoken';

const JWT_SECRET = process.env['JWT_SECRET'] || 'default-secret-key';
const SALT_ROUNDS = 10000; // PBKDF2 iterations

export const registerUser = async (input: RegisterInput): Promise<User> => {
  try {
    // Check if user with email already exists
    const existingUserByEmail = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, input.email))
      .limit(1)
      .execute();

    if (existingUserByEmail.length > 0) {
      throw new Error('User with this email already exists');
    }

    // Check if user with username already exists
    const existingUserByUsername = await db.select()
      .from(usersTable)
      .where(eq(usersTable.username, input.username))
      .limit(1)
      .execute();

    if (existingUserByUsername.length > 0) {
      throw new Error('User with this username already exists');
    }

    // Hash the password using PBKDF2
    const salt = randomBytes(32).toString('hex');
    const hash = pbkdf2Sync(input.password, salt, SALT_ROUNDS, 64, 'sha256').toString('hex');
    const password_hash = `${salt}:${hash}`;

    // Insert new user
    const result = await db.insert(usersTable)
      .values({
        username: input.username,
        email: input.email,
        password_hash,
        full_name: input.full_name || null
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('User registration failed:', error);
    throw error;
  }
};

export const loginUser = async (input: LoginInput): Promise<{ user: User; token: string }> => {
  try {
    // Find user by email
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.email, input.email))
      .limit(1)
      .execute();

    if (users.length === 0) {
      throw new Error('Invalid email or password');
    }

    const user = users[0];

    // Verify password using PBKDF2
    const [salt, storedHash] = user.password_hash.split(':');
    const hash = pbkdf2Sync(input.password, salt, SALT_ROUNDS, 64, 'sha256').toString('hex');
    const isPasswordValid = hash === storedHash;

    if (!isPasswordValid) {
      throw new Error('Invalid email or password');
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user.id, email: user.email },
      JWT_SECRET,
      { expiresIn: '24h' }
    );

    return {
      user,
      token
    };
  } catch (error) {
    console.error('User login failed:', error);
    throw error;
  }
};

export const getCurrentUser = async (userId: number): Promise<User> => {
  try {
    const users = await db.select()
      .from(usersTable)
      .where(eq(usersTable.id, userId))
      .limit(1)
      .execute();

    if (users.length === 0) {
      throw new Error('User not found');
    }

    return users[0];
  } catch (error) {
    console.error('Get current user failed:', error);
    throw error;
  }
};