import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable, columnsTable, cardsTable } from '../db/schema';
import { type CreateColumnInput, type UpdateColumnInput } from '../schema';
import { 
  createColumn, 
  getBoardColumns, 
  updateColumn, 
  deleteColumn, 
  reorderColumns 
} from '../handlers/columns';
import { eq } from 'drizzle-orm';

describe('columns handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testUserId: number;
  let otherUserId: number;
  let testBoardId: number;
  let otherBoardId: number;

  beforeEach(async () => {
    // Create test users
    const users = await db.insert(usersTable)
      .values([
        {
          username: 'testuser',
          email: 'test@example.com',
          password_hash: 'hash123',
          full_name: 'Test User'
        },
        {
          username: 'otheruser',
          email: 'other@example.com',
          password_hash: 'hash456',
          full_name: 'Other User'
        }
      ])
      .returning()
      .execute();

    testUserId = users[0].id;
    otherUserId = users[1].id;

    // Create test boards
    const boards = await db.insert(boardsTable)
      .values([
        {
          name: 'Test Board',
          description: 'A board for testing',
          user_id: testUserId
        },
        {
          name: 'Other Board',
          description: 'Another user\'s board',
          user_id: otherUserId
        }
      ])
      .returning()
      .execute();

    testBoardId = boards[0].id;
    otherBoardId = boards[1].id;
  });

  describe('createColumn', () => {
    const testInput: CreateColumnInput = {
      name: 'To Do',
      board_id: 0, // Will be set in tests
    };

    it('should create a column with auto position', async () => {
      const input = { ...testInput, board_id: testBoardId };
      const result = await createColumn(input, testUserId);

      expect(result.name).toEqual('To Do');
      expect(result.board_id).toEqual(testBoardId);
      expect(result.position).toEqual(0);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should create a column with specified position', async () => {
      const input: CreateColumnInput = {
        name: 'In Progress',
        board_id: testBoardId,
        position: 5
      };
      
      const result = await createColumn(input, testUserId);

      expect(result.name).toEqual('In Progress');
      expect(result.position).toEqual(5);
    });

    it('should increment position automatically for multiple columns', async () => {
      const input1 = { ...testInput, board_id: testBoardId, name: 'Column 1' };
      const input2 = { ...testInput, board_id: testBoardId, name: 'Column 2' };

      const result1 = await createColumn(input1, testUserId);
      const result2 = await createColumn(input2, testUserId);

      expect(result1.position).toEqual(0);
      expect(result2.position).toEqual(1);
    });

    it('should save column to database', async () => {
      const input = { ...testInput, board_id: testBoardId };
      const result = await createColumn(input, testUserId);

      const columns = await db.select()
        .from(columnsTable)
        .where(eq(columnsTable.id, result.id))
        .execute();

      expect(columns).toHaveLength(1);
      expect(columns[0].name).toEqual('To Do');
      expect(columns[0].board_id).toEqual(testBoardId);
    });

    it('should reject creation for non-existent board', async () => {
      const input = { ...testInput, board_id: 99999 };

      await expect(createColumn(input, testUserId))
        .rejects.toThrow(/board not found/i);
    });

    it('should reject creation for board not owned by user', async () => {
      const input = { ...testInput, board_id: otherBoardId };

      await expect(createColumn(input, testUserId))
        .rejects.toThrow(/access denied/i);
    });
  });

  describe('getBoardColumns', () => {
    beforeEach(async () => {
      // Create test columns
      await db.insert(columnsTable)
        .values([
          { name: 'To Do', board_id: testBoardId, position: 2 },
          { name: 'In Progress', board_id: testBoardId, position: 0 },
          { name: 'Done', board_id: testBoardId, position: 1 }
        ])
        .execute();
    });

    it('should return columns ordered by position', async () => {
      const result = await getBoardColumns(testBoardId, testUserId);

      expect(result).toHaveLength(3);
      expect(result[0].name).toEqual('In Progress');
      expect(result[0].position).toEqual(0);
      expect(result[1].name).toEqual('Done');
      expect(result[1].position).toEqual(1);
      expect(result[2].name).toEqual('To Do');
      expect(result[2].position).toEqual(2);
    });

    it('should return empty array for board with no columns', async () => {
      const result = await getBoardColumns(otherBoardId, otherUserId);

      expect(result).toHaveLength(0);
    });

    it('should reject request for non-existent board', async () => {
      await expect(getBoardColumns(99999, testUserId))
        .rejects.toThrow(/board not found/i);
    });

    it('should reject request for board not owned by user', async () => {
      await expect(getBoardColumns(otherBoardId, testUserId))
        .rejects.toThrow(/access denied/i);
    });
  });

  describe('updateColumn', () => {
    let testColumnId: number;

    beforeEach(async () => {
      const columns = await db.insert(columnsTable)
        .values({
          name: 'Original Name',
          board_id: testBoardId,
          position: 0
        })
        .returning()
        .execute();

      testColumnId = columns[0].id;
    });

    it('should update column name', async () => {
      const input: UpdateColumnInput = {
        id: testColumnId,
        name: 'Updated Name'
      };

      const result = await updateColumn(input, testUserId);

      expect(result.name).toEqual('Updated Name');
      expect(result.position).toEqual(0); // Position unchanged
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should update column position', async () => {
      const input: UpdateColumnInput = {
        id: testColumnId,
        position: 5
      };

      const result = await updateColumn(input, testUserId);

      expect(result.name).toEqual('Original Name'); // Name unchanged
      expect(result.position).toEqual(5);
    });

    it('should update both name and position', async () => {
      const input: UpdateColumnInput = {
        id: testColumnId,
        name: 'New Name',
        position: 3
      };

      const result = await updateColumn(input, testUserId);

      expect(result.name).toEqual('New Name');
      expect(result.position).toEqual(3);
    });

    it('should save changes to database', async () => {
      const input: UpdateColumnInput = {
        id: testColumnId,
        name: 'Database Updated'
      };

      await updateColumn(input, testUserId);

      const columns = await db.select()
        .from(columnsTable)
        .where(eq(columnsTable.id, testColumnId))
        .execute();

      expect(columns[0].name).toEqual('Database Updated');
    });

    it('should reject update for non-existent column', async () => {
      const input: UpdateColumnInput = {
        id: 99999,
        name: 'Should Fail'
      };

      await expect(updateColumn(input, testUserId))
        .rejects.toThrow(/column not found/i);
    });

    it('should reject update for column not owned by user', async () => {
      // Create column in other user's board
      const otherColumns = await db.insert(columnsTable)
        .values({
          name: 'Other Column',
          board_id: otherBoardId,
          position: 0
        })
        .returning()
        .execute();

      const input: UpdateColumnInput = {
        id: otherColumns[0].id,
        name: 'Should Fail'
      };

      await expect(updateColumn(input, testUserId))
        .rejects.toThrow(/access denied/i);
    });
  });

  describe('deleteColumn', () => {
    let testColumnId: number;

    beforeEach(async () => {
      const columns = await db.insert(columnsTable)
        .values({
          name: 'To Delete',
          board_id: testBoardId,
          position: 0
        })
        .returning()
        .execute();

      testColumnId = columns[0].id;
    });

    it('should delete a column', async () => {
      const result = await deleteColumn(testColumnId, testUserId);

      expect(result.success).toBe(true);

      // Verify column is deleted
      const columns = await db.select()
        .from(columnsTable)
        .where(eq(columnsTable.id, testColumnId))
        .execute();

      expect(columns).toHaveLength(0);
    });

    it('should cascade delete cards in the column', async () => {
      // Create a card in the column
      const cards = await db.insert(cardsTable)
        .values({
          title: 'Test Card',
          deadline: new Date(),
          column_id: testColumnId,
          position: 0
        })
        .returning()
        .execute();

      const cardId = cards[0].id;

      // Delete the column
      await deleteColumn(testColumnId, testUserId);

      // Verify card is also deleted
      const remainingCards = await db.select()
        .from(cardsTable)
        .where(eq(cardsTable.id, cardId))
        .execute();

      expect(remainingCards).toHaveLength(0);
    });

    it('should reject deletion for non-existent column', async () => {
      await expect(deleteColumn(99999, testUserId))
        .rejects.toThrow(/column not found/i);
    });

    it('should reject deletion for column not owned by user', async () => {
      // Create column in other user's board
      const otherColumns = await db.insert(columnsTable)
        .values({
          name: 'Other Column',
          board_id: otherBoardId,
          position: 0
        })
        .returning()
        .execute();

      await expect(deleteColumn(otherColumns[0].id, testUserId))
        .rejects.toThrow(/access denied/i);
    });
  });

  describe('reorderColumns', () => {
    let column1Id: number;
    let column2Id: number;
    let column3Id: number;

    beforeEach(async () => {
      const columns = await db.insert(columnsTable)
        .values([
          { name: 'Column A', board_id: testBoardId, position: 0 },
          { name: 'Column B', board_id: testBoardId, position: 1 },
          { name: 'Column C', board_id: testBoardId, position: 2 }
        ])
        .returning()
        .execute();

      column1Id = columns[0].id;
      column2Id = columns[1].id;
      column3Id = columns[2].id;
    });

    it('should reorder columns correctly', async () => {
      const newOrder = [column3Id, column1Id, column2Id];
      const result = await reorderColumns(testBoardId, newOrder, testUserId);

      expect(result).toHaveLength(3);
      expect(result[0].name).toEqual('Column C');
      expect(result[0].position).toEqual(0);
      expect(result[1].name).toEqual('Column A');
      expect(result[1].position).toEqual(1);
      expect(result[2].name).toEqual('Column B');
      expect(result[2].position).toEqual(2);
    });

    it('should save reorder to database', async () => {
      const newOrder = [column2Id, column3Id, column1Id];
      await reorderColumns(testBoardId, newOrder, testUserId);

      const columns = await db.select()
        .from(columnsTable)
        .where(eq(columnsTable.board_id, testBoardId))
        .execute();

      // Check positions were updated correctly
      const columnA = columns.find(c => c.name === 'Column A');
      const columnB = columns.find(c => c.name === 'Column B');
      const columnC = columns.find(c => c.name === 'Column C');

      expect(columnB?.position).toEqual(0);
      expect(columnC?.position).toEqual(1);
      expect(columnA?.position).toEqual(2);
    });

    it('should reject reorder for non-existent board', async () => {
      const newOrder = [column1Id, column2Id, column3Id];

      await expect(reorderColumns(99999, newOrder, testUserId))
        .rejects.toThrow(/board not found/i);
    });

    it('should reject reorder for board not owned by user', async () => {
      const newOrder = [column1Id, column2Id, column3Id];

      await expect(reorderColumns(otherBoardId, newOrder, testUserId))
        .rejects.toThrow(/access denied/i);
    });

    it('should reject reorder with invalid column IDs', async () => {
      const newOrder = [column1Id, 99999, column3Id];

      await expect(reorderColumns(testBoardId, newOrder, testUserId))
        .rejects.toThrow(/invalid column ids/i);
    });

    it('should handle partial reorder', async () => {
      // Only reorder 2 of 3 columns
      const newOrder = [column2Id, column1Id];
      const result = await reorderColumns(testBoardId, newOrder, testUserId);

      // Should still return all columns, but only specified ones have updated positions
      expect(result).toHaveLength(3);
      expect(result.find(c => c.name === 'Column B')?.position).toEqual(0);
      expect(result.find(c => c.name === 'Column A')?.position).toEqual(1);
      expect(result.find(c => c.name === 'Column C')?.position).toEqual(2); // Unchanged
    });
  });
});