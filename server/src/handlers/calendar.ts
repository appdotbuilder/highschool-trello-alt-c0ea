import { db } from '../db';
import { cardsTable, recurringTasksTable, boardsTable, columnsTable } from '../db/schema';
import { type CalendarQuery, type CalendarEvent } from '../schema';
import { eq, and, gte, lte, between, SQL } from 'drizzle-orm';

// Helper function to generate recurring task instances within a date range
const generateRecurringTaskInstances = (
  task: any,
  startDate: Date,
  endDate: Date
): CalendarEvent[] => {
  const instances: CalendarEvent[] = [];
  const taskStartDate = new Date(task.start_date);
  const taskEndDate = task.end_date ? new Date(task.end_date) : null;
  
  // Start from the later of task start date or query start date
  const iterationStart = new Date(Math.max(taskStartDate.getTime(), startDate.getTime()));
  
  let currentDate = new Date(iterationStart);
  
  while (currentDate <= endDate && (!taskEndDate || currentDate <= taskEndDate)) {
    instances.push({
      id: task.id,
      title: task.title,
      description: task.description,
      start_date: new Date(currentDate),
      end_date: null,
      type: 'recurring_task',
      priority: task.priority,
      assignee: task.assignee,
      board_id: task.board_id,
      column_id: task.column_id
    });
    
    // Increment date based on pattern
    switch (task.pattern) {
      case 'daily':
        currentDate.setDate(currentDate.getDate() + 1);
        break;
      case 'weekly':
        currentDate.setDate(currentDate.getDate() + 7);
        break;
      case 'monthly':
        currentDate.setMonth(currentDate.getMonth() + 1);
        break;
      case 'yearly':
        currentDate.setFullYear(currentDate.getFullYear() + 1);
        break;
    }
  }
  
  return instances;
};

export const getCalendarEventsForDateRange = async (
  startDate: Date, 
  endDate: Date, 
  userId: number, 
  boardId?: number
): Promise<CalendarEvent[]> => {
  try {
    const events: CalendarEvent[] = [];
    
    // Build conditions for user access (through board ownership)
    const conditions: SQL<unknown>[] = [];
    
    // Query cards within date range - build query step by step
    const cardsBaseQuery = db.select({
      id: cardsTable.id,
      title: cardsTable.title,
      description: cardsTable.description,
      deadline: cardsTable.deadline,
      priority: cardsTable.priority,
      assignee: cardsTable.assignee,
      column_id: cardsTable.column_id,
      board_id: boardsTable.id
    })
    .from(cardsTable)
    .innerJoin(columnsTable, eq(cardsTable.column_id, columnsTable.id))
    .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id));
    
    // Add user and date filters
    conditions.push(eq(boardsTable.user_id, userId));
    conditions.push(between(cardsTable.deadline, startDate, endDate));
    
    if (boardId) {
      conditions.push(eq(boardsTable.id, boardId));
    }
    
    const cardsQuery = cardsBaseQuery.where(and(...conditions));
    
    const cards = await cardsQuery.execute();
    
    // Convert cards to calendar events
    cards.forEach(card => {
      events.push({
        id: card.id,
        title: card.title,
        description: card.description,
        start_date: card.deadline,
        end_date: null,
        type: 'card',
        priority: card.priority,
        assignee: card.assignee,
        board_id: card.board_id,
        column_id: card.column_id
      });
    });
    
    // Query recurring tasks that might have instances in date range
    const taskConditions: SQL<unknown>[] = [];
    
    const tasksBaseQuery = db.select()
      .from(recurringTasksTable)
      .innerJoin(boardsTable, eq(recurringTasksTable.board_id, boardsTable.id));
    
    // Task must start before or during the range
    taskConditions.push(eq(boardsTable.user_id, userId));
    taskConditions.push(lte(recurringTasksTable.start_date, endDate));
    
    if (boardId) {
      taskConditions.push(eq(boardsTable.id, boardId));
    }
    
    const tasksQuery = tasksBaseQuery.where(and(...taskConditions));
    
    const tasks = await tasksQuery.execute();
    
    // Generate recurring task instances
    tasks.forEach(result => {
      const task = result.recurring_tasks;
      const instances = generateRecurringTaskInstances(task, startDate, endDate);
      events.push(...instances);
    });
    
    // Sort events by date
    events.sort((a, b) => a.start_date.getTime() - b.start_date.getTime());
    
    return events;
  } catch (error) {
    console.error('Failed to fetch calendar events for date range:', error);
    throw error;
  }
};

export const getCalendarEvents = async (query: CalendarQuery, userId: number): Promise<CalendarEvent[]> => {
  try {
    let startDate: Date, endDate: Date;
    const queryDate = new Date(query.date);
    
    switch (query.view) {
      case 'day':
        startDate = new Date(queryDate);
        startDate.setHours(0, 0, 0, 0);
        endDate = new Date(queryDate);
        endDate.setHours(23, 59, 59, 999);
        break;
        
      case 'week':
        // Get start of week (Sunday)
        startDate = new Date(queryDate);
        const dayOfWeek = startDate.getDay();
        startDate.setDate(startDate.getDate() - dayOfWeek);
        startDate.setHours(0, 0, 0, 0);
        
        endDate = new Date(startDate);
        endDate.setDate(endDate.getDate() + 6);
        endDate.setHours(23, 59, 59, 999);
        break;
        
      case 'month':
        // Get start of month
        startDate = new Date(queryDate.getFullYear(), queryDate.getMonth(), 1);
        startDate.setHours(0, 0, 0, 0);
        
        // Get end of month
        endDate = new Date(queryDate.getFullYear(), queryDate.getMonth() + 1, 0);
        endDate.setHours(23, 59, 59, 999);
        break;
        
      default:
        throw new Error(`Invalid calendar view: ${query.view}`);
    }
    
    return await getCalendarEventsForDateRange(startDate, endDate, userId, query.board_id);
  } catch (error) {
    console.error('Failed to fetch calendar events:', error);
    throw error;
  }
};

export const createCardFromCalendar = async (
  title: string,
  deadline: Date,
  boardId: number,
  columnId: number | null,
  userId: number
): Promise<CalendarEvent> => {
  try {
    // Verify board exists and belongs to user
    const board = await db.select()
      .from(boardsTable)
      .where(and(eq(boardsTable.id, boardId), eq(boardsTable.user_id, userId)))
      .execute();
    
    if (board.length === 0) {
      throw new Error('Board not found or access denied');
    }
    
    let finalColumnId = columnId;
    
    // If no column specified, get the first column of the board
    if (!finalColumnId) {
      const columns = await db.select()
        .from(columnsTable)
        .where(eq(columnsTable.board_id, boardId))
        .orderBy(columnsTable.position)
        .limit(1)
        .execute();
      
      if (columns.length === 0) {
        throw new Error('No columns found in board');
      }
      
      finalColumnId = columns[0].id;
    } else {
      // Verify column exists and belongs to the board
      const column = await db.select()
        .from(columnsTable)
        .where(and(eq(columnsTable.id, finalColumnId), eq(columnsTable.board_id, boardId)))
        .execute();
      
      if (column.length === 0) {
        throw new Error('Column not found or does not belong to board');
      }
    }
    
    // Get next position in column
    const lastCard = await db.select()
      .from(cardsTable)
      .where(eq(cardsTable.column_id, finalColumnId))
      .orderBy(cardsTable.position)
      .execute();
    
    const nextPosition = lastCard.length > 0 ? Math.max(...lastCard.map(c => c.position)) + 1 : 1;
    
    // Create the card
    const result = await db.insert(cardsTable)
      .values({
        title,
        deadline,
        column_id: finalColumnId,
        position: nextPosition
      })
      .returning()
      .execute();
    
    const newCard = result[0];
    
    return {
      id: newCard.id,
      title: newCard.title,
      description: newCard.description,
      start_date: newCard.deadline,
      end_date: null,
      type: 'card',
      priority: newCard.priority,
      assignee: newCard.assignee,
      board_id: boardId,
      column_id: newCard.column_id
    };
  } catch (error) {
    console.error('Failed to create card from calendar:', error);
    throw error;
  }
};

export const getDayView = async (date: Date, userId: number): Promise<CalendarEvent[]> => {
  try {
    const startDate = new Date(date);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(date);
    endDate.setHours(23, 59, 59, 999);
    
    return await getCalendarEventsForDateRange(startDate, endDate, userId);
  } catch (error) {
    console.error('Failed to fetch day view:', error);
    throw error;
  }
};

export const getWeekView = async (startOfWeek: Date, userId: number): Promise<CalendarEvent[]> => {
  try {
    const startDate = new Date(startOfWeek);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(startOfWeek);
    endDate.setDate(endDate.getDate() + 6);
    endDate.setHours(23, 59, 59, 999);
    
    return await getCalendarEventsForDateRange(startDate, endDate, userId);
  } catch (error) {
    console.error('Failed to fetch week view:', error);
    throw error;
  }
};

export const getMonthView = async (year: number, month: number, userId: number): Promise<CalendarEvent[]> => {
  try {
    // month is 1-based, but Date constructor expects 0-based
    const startDate = new Date(year, month - 1, 1);
    startDate.setHours(0, 0, 0, 0);
    
    const endDate = new Date(year, month, 0); // Last day of month
    endDate.setHours(23, 59, 59, 999);
    
    return await getCalendarEventsForDateRange(startDate, endDate, userId);
  } catch (error) {
    console.error('Failed to fetch month view:', error);
    throw error;
  }
};