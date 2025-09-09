import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable, columnsTable, recurringTasksTable, cardsTable } from '../db/schema';
import { type CreateRecurringTaskInput } from '../schema';
import { 
  createRecurringTask, 
  getUserRecurringTasks, 
  getRecurringTaskById,
  updateRecurringTask,
  deleteRecurringTask,
  generateRecurringCards
} from '../handlers/recurring_tasks';
import { eq, and } from 'drizzle-orm';

describe('recurring_tasks handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testUserId: number;
  let testBoardId: number;
  let testColumnId: number;
  let otherUserId: number;
  let otherBoardId: number;

  beforeEach(async () => {
    // Create test users
    const users = await db.insert(usersTable)
      .values([
        {
          username: 'testuser',
          email: 'test@example.com',
          password_hash: 'hashedpassword',
          full_name: 'Test User'
        },
        {
          username: 'otheruser',
          email: 'other@example.com',
          password_hash: 'hashedpassword',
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

    // Create test column
    const columns = await db.insert(columnsTable)
      .values({
        name: 'Test Column',
        board_id: testBoardId,
        position: 0
      })
      .returning()
      .execute();

    testColumnId = columns[0].id;
  });

  describe('createRecurringTask', () => {
    const testInput: CreateRecurringTaskInput = {
      title: 'Daily Standup',
      description: 'Team standup meeting',
      pattern: 'daily',
      start_date: new Date('2024-01-01'),
      end_date: new Date('2024-12-31'),
      assignee: 'john@example.com',
      priority: 'medium',
      board_id: 0, // Will be set in test
      column_id: 0  // Will be set in test
    };

    it('should create a recurring task', async () => {
      const input = { ...testInput, board_id: testBoardId, column_id: testColumnId };
      
      const result = await createRecurringTask(input, testUserId);

      expect(result.title).toEqual('Daily Standup');
      expect(result.description).toEqual('Team standup meeting');
      expect(result.pattern).toEqual('daily');
      expect(result.start_date).toEqual(new Date('2024-01-01'));
      expect(result.end_date).toEqual(new Date('2024-12-31'));
      expect(result.assignee).toEqual('john@example.com');
      expect(result.priority).toEqual('medium');
      expect(result.board_id).toEqual(testBoardId);
      expect(result.column_id).toEqual(testColumnId);
      expect(result.user_id).toEqual(testUserId);
      expect(result.id).toBeDefined();
      expect(result.created_at).toBeInstanceOf(Date);
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should create recurring task without optional fields', async () => {
      const input: CreateRecurringTaskInput = {
        title: 'Simple Task',
        pattern: 'weekly',
        start_date: new Date('2024-01-01'),
        board_id: testBoardId
      };

      const result = await createRecurringTask(input, testUserId);

      expect(result.title).toEqual('Simple Task');
      expect(result.description).toBeNull();
      expect(result.end_date).toBeNull();
      expect(result.assignee).toBeNull();
      expect(result.priority).toBeNull();
      expect(result.column_id).toBeNull();
      expect(result.pattern).toEqual('weekly');
    });

    it('should save recurring task to database', async () => {
      const input = { ...testInput, board_id: testBoardId, column_id: testColumnId };
      
      const result = await createRecurringTask(input, testUserId);

      const tasks = await db.select()
        .from(recurringTasksTable)
        .where(eq(recurringTasksTable.id, result.id))
        .execute();

      expect(tasks).toHaveLength(1);
      expect(tasks[0].title).toEqual('Daily Standup');
      expect(tasks[0].user_id).toEqual(testUserId);
      expect(tasks[0].board_id).toEqual(testBoardId);
    });

    it('should throw error for non-existent board', async () => {
      const input = { ...testInput, board_id: 99999, column_id: testColumnId };
      
      await expect(createRecurringTask(input, testUserId)).rejects.toThrow(/board not found/i);
    });

    it('should throw error for board owned by different user', async () => {
      const input = { ...testInput, board_id: otherBoardId, column_id: testColumnId };
      
      await expect(createRecurringTask(input, testUserId)).rejects.toThrow(/board not found/i);
    });

    it('should throw error for non-existent column', async () => {
      const input = { ...testInput, board_id: testBoardId, column_id: 99999 };
      
      await expect(createRecurringTask(input, testUserId)).rejects.toThrow(/column not found/i);
    });
  });

  describe('getUserRecurringTasks', () => {
    beforeEach(async () => {
      // Create test recurring tasks
      await db.insert(recurringTasksTable)
        .values([
          {
            title: 'Task 1',
            pattern: 'daily',
            start_date: new Date('2024-01-01'),
            board_id: testBoardId,
            user_id: testUserId
          },
          {
            title: 'Task 2',
            pattern: 'weekly',
            start_date: new Date('2024-01-01'),
            board_id: testBoardId,
            user_id: testUserId
          },
          {
            title: 'Other User Task',
            pattern: 'monthly',
            start_date: new Date('2024-01-01'),
            board_id: otherBoardId,
            user_id: otherUserId
          }
        ])
        .execute();
    });

    it('should return all user recurring tasks', async () => {
      const result = await getUserRecurringTasks(testUserId);

      expect(result).toHaveLength(2);
      expect(result.map(t => t.title)).toContain('Task 1');
      expect(result.map(t => t.title)).toContain('Task 2');
      expect(result.map(t => t.title)).not.toContain('Other User Task');
      expect(result.every(t => t.user_id === testUserId)).toBe(true);
    });

    it('should return empty array for user with no tasks', async () => {
      // Create a new user with no tasks
      const newUser = await db.insert(usersTable)
        .values({
          username: 'newuser',
          email: 'new@example.com',
          password_hash: 'hashedpassword'
        })
        .returning()
        .execute();

      const result = await getUserRecurringTasks(newUser[0].id);

      expect(result).toHaveLength(0);
    });
  });

  describe('getRecurringTaskById', () => {
    let taskId: number;

    beforeEach(async () => {
      const tasks = await db.insert(recurringTasksTable)
        .values({
          title: 'Test Task',
          description: 'A test task',
          pattern: 'daily',
          start_date: new Date('2024-01-01'),
          board_id: testBoardId,
          user_id: testUserId
        })
        .returning()
        .execute();

      taskId = tasks[0].id;
    });

    it('should return recurring task by id', async () => {
      const result = await getRecurringTaskById(taskId, testUserId);

      expect(result.id).toEqual(taskId);
      expect(result.title).toEqual('Test Task');
      expect(result.description).toEqual('A test task');
      expect(result.pattern).toEqual('daily');
      expect(result.user_id).toEqual(testUserId);
    });

    it('should throw error for non-existent task', async () => {
      await expect(getRecurringTaskById(99999, testUserId)).rejects.toThrow(/not found/i);
    });

    it('should throw error for task owned by different user', async () => {
      await expect(getRecurringTaskById(taskId, otherUserId)).rejects.toThrow(/not found/i);
    });
  });

  describe('updateRecurringTask', () => {
    let taskId: number;

    beforeEach(async () => {
      const tasks = await db.insert(recurringTasksTable)
        .values({
          title: 'Original Title',
          description: 'Original description',
          pattern: 'daily',
          start_date: new Date('2024-01-01'),
          board_id: testBoardId,
          user_id: testUserId
        })
        .returning()
        .execute();

      taskId = tasks[0].id;
    });

    it('should update recurring task fields', async () => {
      const updates = {
        title: 'Updated Title',
        description: 'Updated description',
        pattern: 'weekly' as const,
        priority: 'high' as const
      };

      const result = await updateRecurringTask(taskId, updates, testUserId);

      expect(result.title).toEqual('Updated Title');
      expect(result.description).toEqual('Updated description');
      expect(result.pattern).toEqual('weekly');
      expect(result.priority).toEqual('high');
      expect(result.updated_at).toBeInstanceOf(Date);
    });

    it('should update recurring task in database', async () => {
      const updates = { title: 'Database Updated' };

      await updateRecurringTask(taskId, updates, testUserId);

      const tasks = await db.select()
        .from(recurringTasksTable)
        .where(eq(recurringTasksTable.id, taskId))
        .execute();

      expect(tasks[0].title).toEqual('Database Updated');
    });

    it('should throw error for non-existent task', async () => {
      const updates = { title: 'New Title' };

      await expect(updateRecurringTask(99999, updates, testUserId)).rejects.toThrow(/not found/i);
    });

    it('should throw error for task owned by different user', async () => {
      const updates = { title: 'New Title' };

      await expect(updateRecurringTask(taskId, updates, otherUserId)).rejects.toThrow(/not found/i);
    });
  });

  describe('deleteRecurringTask', () => {
    let taskId: number;

    beforeEach(async () => {
      const tasks = await db.insert(recurringTasksTable)
        .values({
          title: 'Task to Delete',
          pattern: 'daily',
          start_date: new Date('2024-01-01'),
          board_id: testBoardId,
          user_id: testUserId
        })
        .returning()
        .execute();

      taskId = tasks[0].id;
    });

    it('should delete recurring task', async () => {
      const result = await deleteRecurringTask(taskId, testUserId);

      expect(result.success).toBe(true);

      // Verify task is deleted from database
      const tasks = await db.select()
        .from(recurringTasksTable)
        .where(eq(recurringTasksTable.id, taskId))
        .execute();

      expect(tasks).toHaveLength(0);
    });

    it('should throw error for non-existent task', async () => {
      await expect(deleteRecurringTask(99999, testUserId)).rejects.toThrow(/not found/i);
    });

    it('should throw error for task owned by different user', async () => {
      await expect(deleteRecurringTask(taskId, otherUserId)).rejects.toThrow(/not found/i);
    });
  });

  describe('generateRecurringCards', () => {
    beforeEach(async () => {
      // Create recurring tasks with different patterns
      await db.insert(recurringTasksTable)
        .values([
          {
            title: 'Daily Task',
            pattern: 'daily',
            start_date: new Date('2024-01-01'),
            end_date: new Date('2024-01-05'),
            board_id: testBoardId,
            column_id: testColumnId,
            user_id: testUserId,
            priority: 'high'
          },
          {
            title: 'Weekly Task',
            pattern: 'weekly',
            start_date: new Date('2024-01-01'),
            board_id: testBoardId,
            column_id: testColumnId,
            user_id: testUserId
          },
          {
            title: 'Other User Task',
            pattern: 'daily',
            start_date: new Date('2024-01-01'),
            board_id: otherBoardId,
            user_id: otherUserId
          }
        ])
        .execute();
    });

    it('should generate cards from recurring tasks', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-03');

      const result = await generateRecurringCards(startDate, endDate, testUserId);

      expect(result.generated).toBeGreaterThan(0);

      // Check that cards were created
      const cards = await db.select()
        .from(cardsTable)
        .where(eq(cardsTable.column_id, testColumnId))
        .execute();

      expect(cards.length).toBeGreaterThan(0);
      
      // Should have daily cards for 3 days (Jan 1-3) plus weekly card for Jan 1
      const dailyCards = cards.filter(c => c.title === 'Daily Task');
      const weeklyCards = cards.filter(c => c.title === 'Weekly Task');
      
      expect(dailyCards.length).toEqual(3); // Jan 1, 2, 3
      expect(weeklyCards.length).toEqual(1); // Jan 1
    });

    it('should not generate duplicate cards', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-02');

      // Generate cards first time
      const firstResult = await generateRecurringCards(startDate, endDate, testUserId);
      expect(firstResult.generated).toBeGreaterThan(0);

      // Generate cards second time - should not create duplicates
      const secondResult = await generateRecurringCards(startDate, endDate, testUserId);
      expect(secondResult.generated).toEqual(0);
    });

    it('should respect task end dates', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-10'); // Beyond the daily task end date

      await generateRecurringCards(startDate, endDate, testUserId);

      const dailyCards = await db.select()
        .from(cardsTable)
        .where(and(
          eq(cardsTable.title, 'Daily Task'),
          eq(cardsTable.column_id, testColumnId)
        ))
        .execute();

      // Daily task should only have cards for Jan 1-5 (5 days total)
      expect(dailyCards.length).toEqual(5);
    });

    it('should only generate cards for specified user', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-03');

      await generateRecurringCards(startDate, endDate, testUserId);

      // Should not find cards for other user's tasks
      const allCards = await db.select()
        .from(cardsTable)
        .execute();

      const otherUserCards = allCards.filter(c => c.title === 'Other User Task');
      expect(otherUserCards.length).toEqual(0);
    });

    it('should handle monthly and yearly patterns', async () => {
      // Create monthly and yearly tasks
      await db.insert(recurringTasksTable)
        .values([
          {
            title: 'Monthly Task',
            pattern: 'monthly',
            start_date: new Date('2024-01-01'),
            board_id: testBoardId,
            column_id: testColumnId,
            user_id: testUserId
          },
          {
            title: 'Yearly Task',
            pattern: 'yearly',
            start_date: new Date('2024-01-01'),
            board_id: testBoardId,
            column_id: testColumnId,
            user_id: testUserId
          }
        ])
        .execute();

      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-03-01');

      await generateRecurringCards(startDate, endDate, testUserId);

      const monthlyCards = await db.select()
        .from(cardsTable)
        .where(and(
          eq(cardsTable.title, 'Monthly Task'),
          eq(cardsTable.column_id, testColumnId)
        ))
        .execute();

      const yearlyCards = await db.select()
        .from(cardsTable)
        .where(and(
          eq(cardsTable.title, 'Yearly Task'),
          eq(cardsTable.column_id, testColumnId)
        ))
        .execute();

      expect(monthlyCards.length).toEqual(3); // Jan 1, Feb 1, Mar 1
      expect(yearlyCards.length).toEqual(1); // Jan 1 only
    });
  });
});