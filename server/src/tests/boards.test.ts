import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable } from '../db/schema';
import { type CreateBoardInput, type UpdateBoardInput } from '../schema';
import { 
  createBoard, 
  getUserBoards, 
  getBoardById, 
  updateBoard, 
  deleteBoard 
} from '../handlers/boards';
import { eq } from 'drizzle-orm';

// Test data
const testUser = {
  username: 'testuser',
  email: 'test@example.com',
  password_hash: 'hashedpassword',
  full_name: 'Test User'
};

const testBoardInput: CreateBoardInput = {
  name: 'Test Board',
  description: 'A board for testing'
};

const testBoardInputMinimal: CreateBoardInput = {
  name: 'Minimal Board'
};

describe('Board Handlers', () => {
  let testUserId: number;

  beforeEach(async () => {
    await createDB();
    
    // Create test user
    const userResult = await db.insert(usersTable)
      .values(testUser)
      .returning()
      .execute();
    testUserId = userResult[0].id;
  });

  afterEach(resetDB);

  describe('createBoard', () => {
    it('should create a board with description', async () => {
      const result = await createBoard(testBoardInput, testUserId);

      expect(result.name).toEqual('Test Board');
      expect(result.description).toEqual('A board for testing');
      expect(result.user_id).toEqual(testUserId);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should create a board without description', async () => {
      const result = await createBoard(testBoardInputMinimal, testUserId);

      expect(result.name).toEqual('Minimal Board');
      expect(result.description).toBeNull();
      expect(result.user_id).toEqual(testUserId);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
    });

    it('should save board to database', async () => {
      const result = await createBoard(testBoardInput, testUserId);

      const boards = await db.select()
        .from(boardsTable)
        .where(eq(boardsTable.id, result.id))
        .execute();

      expect(boards).toHaveLength(1);
      expect(boards[0].name).toEqual('Test Board');
      expect(boards[0].description).toEqual('A board for testing');
      expect(boards[0].user_id).toEqual(testUserId);
    });

    it('should throw error for non-existent user', async () => {
      const nonExistentUserId = 99999;
      
      await expect(createBoard(testBoardInput, nonExistentUserId))
        .rejects.toThrow(/User with id .* not found/i);
    });
  });

  describe('getUserBoards', () => {
    it('should return empty array when user has no boards', async () => {
      const result = await getUserBoards(testUserId);
      expect(result).toEqual([]);
    });

    it('should return user boards', async () => {
      // Create test boards
      const board1 = await createBoard(testBoardInput, testUserId);
      const board2 = await createBoard({ name: 'Second Board' }, testUserId);

      const result = await getUserBoards(testUserId);

      expect(result).toHaveLength(2);
      expect(result.map(b => b.id)).toContain(board1.id);
      expect(result.map(b => b.id)).toContain(board2.id);
      expect(result.every(board => board.user_id === testUserId)).toBe(true);
    });

    it('should only return boards for specific user', async () => {
      // Create another user
      const anotherUser = await db.insert(usersTable)
        .values({
          username: 'anotheruser',
          email: 'another@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Another User'
        })
        .returning()
        .execute();

      // Create boards for both users
      await createBoard(testBoardInput, testUserId);
      await createBoard({ name: 'Other User Board' }, anotherUser[0].id);

      const result = await getUserBoards(testUserId);

      expect(result).toHaveLength(1);
      expect(result[0].name).toEqual('Test Board');
      expect(result[0].user_id).toEqual(testUserId);
    });
  });

  describe('getBoardById', () => {
    it('should return board by id for owner', async () => {
      const createdBoard = await createBoard(testBoardInput, testUserId);

      const result = await getBoardById(createdBoard.id, testUserId);

      expect(result.id).toEqual(createdBoard.id);
      expect(result.name).toEqual('Test Board');
      expect(result.description).toEqual('A board for testing');
      expect(result.user_id).toEqual(testUserId);
    });

    it('should throw error for non-existent board', async () => {
      const nonExistentBoardId = 99999;

      await expect(getBoardById(nonExistentBoardId, testUserId))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });

    it('should throw error when user tries to access board they do not own', async () => {
      // Create another user
      const anotherUser = await db.insert(usersTable)
        .values({
          username: 'anotheruser',
          email: 'another@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Another User'
        })
        .returning()
        .execute();

      // Create board for first user
      const createdBoard = await createBoard(testBoardInput, testUserId);

      // Try to access with second user
      await expect(getBoardById(createdBoard.id, anotherUser[0].id))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });
  });

  describe('updateBoard', () => {
    let testBoard: any;

    beforeEach(async () => {
      testBoard = await createBoard(testBoardInput, testUserId);
    });

    it('should update board name', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        name: 'Updated Board Name'
      };

      const result = await updateBoard(updateInput, testUserId);

      expect(result.id).toEqual(testBoard.id);
      expect(result.name).toEqual('Updated Board Name');
      expect(result.description).toEqual('A board for testing'); // Should remain unchanged
      expect(result.user_id).toEqual(testUserId);
    });

    it('should update board description', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        description: 'Updated description'
      };

      const result = await updateBoard(updateInput, testUserId);

      expect(result.id).toEqual(testBoard.id);
      expect(result.name).toEqual('Test Board'); // Should remain unchanged
      expect(result.description).toEqual('Updated description');
    });

    it('should update both name and description', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        name: 'New Name',
        description: 'New description'
      };

      const result = await updateBoard(updateInput, testUserId);

      expect(result.name).toEqual('New Name');
      expect(result.description).toEqual('New description');
    });

    it('should set description to null', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        description: null
      };

      const result = await updateBoard(updateInput, testUserId);

      expect(result.description).toBeNull();
      expect(result.name).toEqual('Test Board'); // Should remain unchanged
    });

    it('should return unchanged board when no fields provided', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id
      };

      const result = await updateBoard(updateInput, testUserId);

      expect(result.name).toEqual(testBoard.name);
      expect(result.description).toEqual(testBoard.description);
    });

    it('should throw error for non-existent board', async () => {
      const updateInput: UpdateBoardInput = {
        id: 99999,
        name: 'Updated Name'
      };

      await expect(updateBoard(updateInput, testUserId))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });

    it('should throw error when user tries to update board they do not own', async () => {
      // Create another user
      const anotherUser = await db.insert(usersTable)
        .values({
          username: 'anotheruser',
          email: 'another@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Another User'
        })
        .returning()
        .execute();

      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        name: 'Updated Name'
      };

      await expect(updateBoard(updateInput, anotherUser[0].id))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });

    it('should persist changes to database', async () => {
      const updateInput: UpdateBoardInput = {
        id: testBoard.id,
        name: 'Database Update Test',
        description: 'Updated in DB'
      };

      await updateBoard(updateInput, testUserId);

      const boards = await db.select()
        .from(boardsTable)
        .where(eq(boardsTable.id, testBoard.id))
        .execute();

      expect(boards).toHaveLength(1);
      expect(boards[0].name).toEqual('Database Update Test');
      expect(boards[0].description).toEqual('Updated in DB');
    });
  });

  describe('deleteBoard', () => {
    let testBoard: any;

    beforeEach(async () => {
      testBoard = await createBoard(testBoardInput, testUserId);
    });

    it('should delete existing board', async () => {
      const result = await deleteBoard(testBoard.id, testUserId);

      expect(result.success).toBe(true);

      // Verify board is deleted from database
      const boards = await db.select()
        .from(boardsTable)
        .where(eq(boardsTable.id, testBoard.id))
        .execute();

      expect(boards).toHaveLength(0);
    });

    it('should throw error for non-existent board', async () => {
      const nonExistentBoardId = 99999;

      await expect(deleteBoard(nonExistentBoardId, testUserId))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });

    it('should throw error when user tries to delete board they do not own', async () => {
      // Create another user
      const anotherUser = await db.insert(usersTable)
        .values({
          username: 'anotheruser',
          email: 'another@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Another User'
        })
        .returning()
        .execute();

      await expect(deleteBoard(testBoard.id, anotherUser[0].id))
        .rejects.toThrow(/Board with id .* not found or not owned by user/i);
    });
  });
});