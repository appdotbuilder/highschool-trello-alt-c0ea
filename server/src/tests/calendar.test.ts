import { afterEach, beforeEach, describe, expect, it } from 'bun:test';
import { resetDB, createDB } from '../helpers';
import { db } from '../db';
import { usersTable, boardsTable, columnsTable, cardsTable, recurringTasksTable } from '../db/schema';
import { type CalendarQuery } from '../schema';
import { eq } from 'drizzle-orm';
import {
  getCalendarEvents,
  getCalendarEventsForDateRange,
  createCardFromCalendar,
  getDayView,
  getWeekView,
  getMonthView
} from '../handlers/calendar';

describe('Calendar Handlers', () => {
  beforeEach(createDB);
  afterEach(resetDB);

  let testUserId: number;
  let testBoardId: number;
  let testColumnId: number;
  let otherUserId: number;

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
          password_hash: 'hashedpassword2',
          full_name: 'Other User'
        }
      ])
      .returning()
      .execute();

    testUserId = users[0].id;
    otherUserId = users[1].id;

    // Create test board
    const boards = await db.insert(boardsTable)
      .values({
        name: 'Test Board',
        description: 'Test board description',
        user_id: testUserId
      })
      .returning()
      .execute();

    testBoardId = boards[0].id;

    // Create test column
    const columns = await db.insert(columnsTable)
      .values({
        name: 'Test Column',
        board_id: testBoardId,
        position: 1
      })
      .returning()
      .execute();

    testColumnId = columns[0].id;
  });

  describe('getCalendarEventsForDateRange', () => {
    it('should fetch cards within date range', async () => {
      const today = new Date();
      const tomorrow = new Date(today);
      tomorrow.setDate(tomorrow.getDate() + 1);
      const dayAfter = new Date(today);
      dayAfter.setDate(dayAfter.getDate() + 2);

      // Create test cards
      await db.insert(cardsTable)
        .values([
          {
            title: 'Card 1',
            deadline: today,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Card 2', 
            deadline: tomorrow,
            column_id: testColumnId,
            position: 2
          },
          {
            title: 'Card 3',
            deadline: dayAfter,
            column_id: testColumnId,
            position: 3
          }
        ])
        .execute();

      const events = await getCalendarEventsForDateRange(today, tomorrow, testUserId);

      expect(events).toHaveLength(2);
      expect(events[0].title).toEqual('Card 1');
      expect(events[0].type).toEqual('card');
      expect(events[0].board_id).toEqual(testBoardId);
      expect(events[1].title).toEqual('Card 2');
      expect(events[1].type).toEqual('card');
    });

    it('should fetch recurring task instances within date range', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-05');

      // Create daily recurring task
      await db.insert(recurringTasksTable)
        .values({
          title: 'Daily Task',
          description: 'Daily recurring task',
          pattern: 'daily',
          start_date: new Date('2024-01-01'),
          board_id: testBoardId,
          user_id: testUserId,
          priority: 'medium'
        })
        .execute();

      const events = await getCalendarEventsForDateRange(startDate, endDate, testUserId);

      expect(events).toHaveLength(5); // 5 days inclusive
      expect(events[0].title).toEqual('Daily Task');
      expect(events[0].type).toEqual('recurring_task');
      expect(events[0].priority).toEqual('medium');
      
      // Check dates are sequential
      events.forEach((event, index) => {
        const expectedDate = new Date('2024-01-01');
        expectedDate.setDate(expectedDate.getDate() + index);
        expect(event.start_date.toDateString()).toEqual(expectedDate.toDateString());
      });
    });

    it('should handle weekly recurring tasks', async () => {
      const startDate = new Date('2024-01-01'); // Monday
      const endDate = new Date('2024-01-21'); // 3 weeks later

      await db.insert(recurringTasksTable)
        .values({
          title: 'Weekly Task',
          pattern: 'weekly',
          start_date: startDate,
          board_id: testBoardId,
          user_id: testUserId
        })
        .execute();

      const events = await getCalendarEventsForDateRange(startDate, endDate, testUserId);

      expect(events).toHaveLength(3); // 3 weeks
      expect(events[0].start_date.toDateString()).toEqual('Mon Jan 01 2024');
      expect(events[1].start_date.toDateString()).toEqual('Mon Jan 08 2024');
      expect(events[2].start_date.toDateString()).toEqual('Mon Jan 15 2024');
    });

    it('should respect recurring task end dates', async () => {
      const startDate = new Date('2024-01-01');
      const endDate = new Date('2024-01-10');
      const taskEndDate = new Date('2024-01-03');

      await db.insert(recurringTasksTable)
        .values({
          title: 'Limited Task',
          pattern: 'daily',
          start_date: startDate,
          end_date: taskEndDate,
          board_id: testBoardId,
          user_id: testUserId
        })
        .execute();

      const events = await getCalendarEventsForDateRange(startDate, endDate, testUserId);

      expect(events).toHaveLength(3); // Only 3 days (Jan 1, 2, 3)
      expect(events[events.length - 1].start_date.toDateString()).toEqual(taskEndDate.toDateString());
    });

    it('should filter by board id when provided', async () => {
      // Create another board and column
      const anotherBoard = await db.insert(boardsTable)
        .values({
          name: 'Another Board',
          user_id: testUserId
        })
        .returning()
        .execute();

      const anotherColumn = await db.insert(columnsTable)
        .values({
          name: 'Another Column',
          board_id: anotherBoard[0].id,
          position: 1
        })
        .returning()
        .execute();

      const today = new Date();

      // Create cards in both boards
      await db.insert(cardsTable)
        .values([
          {
            title: 'Card in Board 1',
            deadline: today,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Card in Board 2',
            deadline: today,
            column_id: anotherColumn[0].id,
            position: 1
          }
        ])
        .execute();

      const events = await getCalendarEventsForDateRange(today, today, testUserId, testBoardId);

      expect(events).toHaveLength(1);
      expect(events[0].title).toEqual('Card in Board 1');
    });

    it('should only return events for the specified user', async () => {
      // Create board for other user
      const otherBoard = await db.insert(boardsTable)
        .values({
          name: 'Other Board',
          user_id: otherUserId
        })
        .returning()
        .execute();

      const otherColumn = await db.insert(columnsTable)
        .values({
          name: 'Other Column',
          board_id: otherBoard[0].id,
          position: 1
        })
        .returning()
        .execute();

      const today = new Date();

      // Create cards for both users
      await db.insert(cardsTable)
        .values([
          {
            title: 'Test User Card',
            deadline: today,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Other User Card',
            deadline: today,
            column_id: otherColumn[0].id,
            position: 1
          }
        ])
        .execute();

      const events = await getCalendarEventsForDateRange(today, today, testUserId);

      expect(events).toHaveLength(1);
      expect(events[0].title).toEqual('Test User Card');
    });

    it('should sort events by date', async () => {
      const date1 = new Date('2024-01-03');
      const date2 = new Date('2024-01-01');
      const date3 = new Date('2024-01-02');

      await db.insert(cardsTable)
        .values([
          {
            title: 'Card 3',
            deadline: date1,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Card 1',
            deadline: date2,
            column_id: testColumnId,
            position: 2
          },
          {
            title: 'Card 2',
            deadline: date3,
            column_id: testColumnId,
            position: 3
          }
        ])
        .execute();

      const events = await getCalendarEventsForDateRange(date2, date1, testUserId);

      expect(events).toHaveLength(3);
      expect(events[0].title).toEqual('Card 1');
      expect(events[1].title).toEqual('Card 2');
      expect(events[2].title).toEqual('Card 3');
    });
  });

  describe('getCalendarEvents', () => {
    it('should fetch day view events', async () => {
      const today = new Date();
      const query: CalendarQuery = {
        view: 'day',
        date: today
      };

      await db.insert(cardsTable)
        .values({
          title: 'Today Card',
          deadline: today,
          column_id: testColumnId,
          position: 1
        })
        .execute();

      const events = await getCalendarEvents(query, testUserId);

      expect(events).toHaveLength(1);
      expect(events[0].title).toEqual('Today Card');
    });

    it('should fetch week view events', async () => {
      const today = new Date();
      const query: CalendarQuery = {
        view: 'week',
        date: today
      };

      // Create cards throughout the week
      const startOfWeek = new Date(today);
      startOfWeek.setDate(today.getDate() - today.getDay());

      await db.insert(cardsTable)
        .values([
          {
            title: 'Week Card 1',
            deadline: startOfWeek,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Week Card 2',
            deadline: new Date(startOfWeek.getTime() + 3 * 24 * 60 * 60 * 1000), // 3 days later
            column_id: testColumnId,
            position: 2
          }
        ])
        .execute();

      const events = await getCalendarEvents(query, testUserId);

      expect(events).toHaveLength(2);
      expect(events[0].title).toEqual('Week Card 1');
      expect(events[1].title).toEqual('Week Card 2');
    });

    it('should fetch month view events', async () => {
      const today = new Date();
      const query: CalendarQuery = {
        view: 'month',
        date: today
      };

      // Create card for start of month
      const startOfMonth = new Date(today.getFullYear(), today.getMonth(), 1);

      await db.insert(cardsTable)
        .values({
          title: 'Month Card',
          deadline: startOfMonth,
          column_id: testColumnId,
          position: 1
        })
        .execute();

      const events = await getCalendarEvents(query, testUserId);

      expect(events).toHaveLength(1);
      expect(events[0].title).toEqual('Month Card');
    });

    it('should filter by board when board_id is provided', async () => {
      const query: CalendarQuery = {
        view: 'day',
        date: new Date(),
        board_id: testBoardId
      };

      const today = new Date();

      await db.insert(cardsTable)
        .values({
          title: 'Board Specific Card',
          deadline: today,
          column_id: testColumnId,
          position: 1
        })
        .execute();

      const events = await getCalendarEvents(query, testUserId);

      expect(events).toHaveLength(1);
      expect(events[0].board_id).toEqual(testBoardId);
    });
  });

  describe('createCardFromCalendar', () => {
    it('should create card with specified column', async () => {
      const deadline = new Date();
      const title = 'Calendar Created Card';

      const event = await createCardFromCalendar(title, deadline, testBoardId, testColumnId, testUserId);

      expect(event.title).toEqual(title);
      expect(event.start_date.toDateString()).toEqual(deadline.toDateString());
      expect(event.type).toEqual('card');
      expect(event.board_id).toEqual(testBoardId);
      expect(event.column_id).toEqual(testColumnId);

      // Verify card was created in database
      const cards = await db.select()
        .from(cardsTable)
        .where(eq(cardsTable.id, event.id))
        .execute();

      expect(cards).toHaveLength(1);
      expect(cards[0].title).toEqual(title);
    });

    it('should create card in first column when columnId is null', async () => {
      const deadline = new Date();
      const title = 'Auto Column Card';

      const event = await createCardFromCalendar(title, deadline, testBoardId, null, testUserId);

      expect(event.column_id).toEqual(testColumnId);
    });

    it('should set correct position for new card', async () => {
      // Create existing cards
      await db.insert(cardsTable)
        .values([
          { title: 'Card 1', deadline: new Date(), column_id: testColumnId, position: 1 },
          { title: 'Card 2', deadline: new Date(), column_id: testColumnId, position: 3 }
        ])
        .execute();

      const event = await createCardFromCalendar('New Card', new Date(), testBoardId, testColumnId, testUserId);

      // Verify position is higher than existing cards
      const cards = await db.select()
        .from(cardsTable)
        .where(eq(cardsTable.id, event.id))
        .execute();

      expect(cards[0].position).toEqual(4); // Max position (3) + 1
    });

    it('should throw error for non-existent board', async () => {
      await expect(
        createCardFromCalendar('Test', new Date(), 999, testColumnId, testUserId)
      ).rejects.toThrow(/Board not found or access denied/i);
    });

    it('should throw error for board not owned by user', async () => {
      await expect(
        createCardFromCalendar('Test', new Date(), testBoardId, testColumnId, otherUserId)
      ).rejects.toThrow(/Board not found or access denied/i);
    });

    it('should throw error for column not in board', async () => {
      // Create column in different board
      const otherBoard = await db.insert(boardsTable)
        .values({ name: 'Other Board', user_id: testUserId })
        .returning()
        .execute();

      const otherColumn = await db.insert(columnsTable)
        .values({ name: 'Other Column', board_id: otherBoard[0].id, position: 1 })
        .returning()
        .execute();

      await expect(
        createCardFromCalendar('Test', new Date(), testBoardId, otherColumn[0].id, testUserId)
      ).rejects.toThrow(/Column not found or does not belong to board/i);
    });
  });

  describe('getDayView', () => {
    it('should return events for specific day', async () => {
      const testDate = new Date('2024-01-15');

      await db.insert(cardsTable)
        .values({
          title: 'Day View Card',
          deadline: testDate,
          column_id: testColumnId,
          position: 1
        })
        .execute();

      const events = await getDayView(testDate, testUserId);

      expect(events).toHaveLength(1);
      expect(events[0].title).toEqual('Day View Card');
    });
  });

  describe('getWeekView', () => {
    it('should return events for week starting from given date', async () => {
      const startOfWeek = new Date('2024-01-14'); // Sunday
      const midWeek = new Date('2024-01-17'); // Wednesday

      await db.insert(cardsTable)
        .values([
          {
            title: 'Week Start Card',
            deadline: startOfWeek,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Mid Week Card',
            deadline: midWeek,
            column_id: testColumnId,
            position: 2
          }
        ])
        .execute();

      const events = await getWeekView(startOfWeek, testUserId);

      expect(events).toHaveLength(2);
      expect(events[0].title).toEqual('Week Start Card');
      expect(events[1].title).toEqual('Mid Week Card');
    });
  });

  describe('getMonthView', () => {
    it('should return events for specific month', async () => {
      const firstDay = new Date(2024, 0, 1); // January 1, 2024
      const midMonth = new Date(2024, 0, 15); // January 15, 2024

      await db.insert(cardsTable)
        .values([
          {
            title: 'Month Start Card',
            deadline: firstDay,
            column_id: testColumnId,
            position: 1
          },
          {
            title: 'Mid Month Card',
            deadline: midMonth,
            column_id: testColumnId,
            position: 2
          }
        ])
        .execute();

      const events = await getMonthView(2024, 1, testUserId); // January 2024

      expect(events).toHaveLength(2);
      expect(events[0].title).toEqual('Month Start Card');
      expect(events[1].title).toEqual('Mid Month Card');
    });
  });
});