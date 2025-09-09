import { initTRPC } from '@trpc/server';
import { createHTTPServer } from '@trpc/server/adapters/standalone';
import 'dotenv/config';
import cors from 'cors';
import superjson from 'superjson';
import { z } from 'zod';

// Import schemas
import {
  registerInputSchema,
  loginInputSchema,
  createBoardInputSchema,
  updateBoardInputSchema,
  createColumnInputSchema,
  updateColumnInputSchema,
  createCardInputSchema,
  updateCardInputSchema,
  createRecurringTaskInputSchema,
  createEmailReminderInputSchema,
  calendarQuerySchema
} from './schema';

// Import handlers
import { registerUser, loginUser, getCurrentUser } from './handlers/auth';
import { createBoard, getUserBoards, getBoardById, updateBoard, deleteBoard } from './handlers/boards';
import { createColumn, getBoardColumns, updateColumn, deleteColumn, reorderColumns } from './handlers/columns';
import { 
  createCard, 
  getColumnCards, 
  getCardById, 
  updateCard, 
  deleteCard, 
  moveCard, 
  getCardsByDeadline 
} from './handlers/cards';
import {
  createRecurringTask,
  getUserRecurringTasks,
  getRecurringTaskById,
  updateRecurringTask,
  deleteRecurringTask,
  generateRecurringCards
} from './handlers/recurring_tasks';
import {
  getCalendarEvents,
  getCalendarEventsForDateRange,
  createCardFromCalendar,
  getDayView,
  getWeekView,
  getMonthView
} from './handlers/calendar';
import {
  createEmailReminder,
  getUserEmailReminders,
  getPendingEmailReminders,
  markReminderAsSent,
  deleteEmailReminder,
  sendEmailReminder,
  processEmailReminderQueue
} from './handlers/email_reminders';

const t = initTRPC.create({
  transformer: superjson,
});

const publicProcedure = t.procedure;
const router = t.router;

const appRouter = router({
  // Health check
  healthcheck: publicProcedure.query(() => {
    return { status: 'ok', timestamp: new Date().toISOString() };
  }),

  // Authentication routes
  auth: router({
    register: publicProcedure
      .input(registerInputSchema)
      .mutation(({ input }) => registerUser(input)),
    
    login: publicProcedure
      .input(loginInputSchema)
      .mutation(({ input }) => loginUser(input)),
    
    getCurrentUser: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getCurrentUser(input.userId))
  }),

  // Board routes
  boards: router({
    create: publicProcedure
      .input(createBoardInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => createBoard(input, input.userId)),
    
    getUserBoards: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getUserBoards(input.userId)),
    
    getById: publicProcedure
      .input(z.object({ boardId: z.number(), userId: z.number() }))
      .query(({ input }) => getBoardById(input.boardId, input.userId)),
    
    update: publicProcedure
      .input(updateBoardInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => updateBoard(input, input.userId)),
    
    delete: publicProcedure
      .input(z.object({ boardId: z.number(), userId: z.number() }))
      .mutation(({ input }) => deleteBoard(input.boardId, input.userId))
  }),

  // Column routes
  columns: router({
    create: publicProcedure
      .input(createColumnInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => createColumn(input, input.userId)),
    
    getBoardColumns: publicProcedure
      .input(z.object({ boardId: z.number(), userId: z.number() }))
      .query(({ input }) => getBoardColumns(input.boardId, input.userId)),
    
    update: publicProcedure
      .input(updateColumnInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => updateColumn(input, input.userId)),
    
    delete: publicProcedure
      .input(z.object({ columnId: z.number(), userId: z.number() }))
      .mutation(({ input }) => deleteColumn(input.columnId, input.userId)),
    
    reorder: publicProcedure
      .input(z.object({ 
        boardId: z.number(), 
        columnIds: z.array(z.number()), 
        userId: z.number() 
      }))
      .mutation(({ input }) => reorderColumns(input.boardId, input.columnIds, input.userId))
  }),

  // Card routes
  cards: router({
    create: publicProcedure
      .input(createCardInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => createCard(input, input.userId)),
    
    getColumnCards: publicProcedure
      .input(z.object({ columnId: z.number(), userId: z.number() }))
      .query(({ input }) => getColumnCards(input.columnId, input.userId)),
    
    getById: publicProcedure
      .input(z.object({ cardId: z.number(), userId: z.number() }))
      .query(({ input }) => getCardById(input.cardId, input.userId)),
    
    update: publicProcedure
      .input(updateCardInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => updateCard(input, input.userId)),
    
    delete: publicProcedure
      .input(z.object({ cardId: z.number(), userId: z.number() }))
      .mutation(({ input }) => deleteCard(input.cardId, input.userId)),
    
    move: publicProcedure
      .input(z.object({ 
        cardId: z.number(), 
        targetColumnId: z.number(), 
        position: z.number(), 
        userId: z.number() 
      }))
      .mutation(({ input }) => moveCard(input.cardId, input.targetColumnId, input.position, input.userId)),
    
    getByDeadline: publicProcedure
      .input(z.object({ 
        startDate: z.coerce.date(), 
        endDate: z.coerce.date(), 
        userId: z.number() 
      }))
      .query(({ input }) => getCardsByDeadline(input.startDate, input.endDate, input.userId))
  }),

  // Recurring tasks routes
  recurringTasks: router({
    create: publicProcedure
      .input(createRecurringTaskInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => createRecurringTask(input, input.userId)),
    
    getUserTasks: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getUserRecurringTasks(input.userId)),
    
    getById: publicProcedure
      .input(z.object({ taskId: z.number(), userId: z.number() }))
      .query(({ input }) => getRecurringTaskById(input.taskId, input.userId)),
    
    update: publicProcedure
      .input(z.object({ 
        taskId: z.number(), 
        data: createRecurringTaskInputSchema.partial(),
        userId: z.number() 
      }))
      .mutation(({ input }) => updateRecurringTask(input.taskId, input.data, input.userId)),
    
    delete: publicProcedure
      .input(z.object({ taskId: z.number(), userId: z.number() }))
      .mutation(({ input }) => deleteRecurringTask(input.taskId, input.userId)),
    
    generateCards: publicProcedure
      .input(z.object({ 
        startDate: z.coerce.date(), 
        endDate: z.coerce.date(), 
        userId: z.number() 
      }))
      .mutation(({ input }) => generateRecurringCards(input.startDate, input.endDate, input.userId))
  }),

  // Calendar routes
  calendar: router({
    getEvents: publicProcedure
      .input(calendarQuerySchema.extend({ userId: z.number() }))
      .query(({ input }) => getCalendarEvents(input, input.userId)),
    
    getEventsForDateRange: publicProcedure
      .input(z.object({ 
        startDate: z.coerce.date(), 
        endDate: z.coerce.date(), 
        userId: z.number(),
        boardId: z.number().optional() 
      }))
      .query(({ input }) => getCalendarEventsForDateRange(
        input.startDate, 
        input.endDate, 
        input.userId, 
        input.boardId
      )),
    
    createCardFromCalendar: publicProcedure
      .input(z.object({ 
        title: z.string(),
        deadline: z.coerce.date(),
        boardId: z.number(),
        columnId: z.number().nullable(),
        userId: z.number() 
      }))
      .mutation(({ input }) => createCardFromCalendar(
        input.title,
        input.deadline,
        input.boardId,
        input.columnId,
        input.userId
      )),
    
    getDayView: publicProcedure
      .input(z.object({ date: z.coerce.date(), userId: z.number() }))
      .query(({ input }) => getDayView(input.date, input.userId)),
    
    getWeekView: publicProcedure
      .input(z.object({ startOfWeek: z.coerce.date(), userId: z.number() }))
      .query(({ input }) => getWeekView(input.startOfWeek, input.userId)),
    
    getMonthView: publicProcedure
      .input(z.object({ year: z.number(), month: z.number(), userId: z.number() }))
      .query(({ input }) => getMonthView(input.year, input.month, input.userId))
  }),

  // Email reminders routes
  emailReminders: router({
    create: publicProcedure
      .input(createEmailReminderInputSchema.extend({ userId: z.number() }))
      .mutation(({ input }) => createEmailReminder(input, input.userId)),
    
    getUserReminders: publicProcedure
      .input(z.object({ userId: z.number() }))
      .query(({ input }) => getUserEmailReminders(input.userId)),
    
    getPending: publicProcedure
      .query(() => getPendingEmailReminders()),
    
    markAsSent: publicProcedure
      .input(z.object({ reminderId: z.number() }))
      .mutation(({ input }) => markReminderAsSent(input.reminderId)),
    
    delete: publicProcedure
      .input(z.object({ reminderId: z.number(), userId: z.number() }))
      .mutation(({ input }) => deleteEmailReminder(input.reminderId, input.userId)),
    
    processQueue: publicProcedure
      .mutation(() => processEmailReminderQueue())
  })
});

export type AppRouter = typeof appRouter;

async function start() {
  const port = process.env['SERVER_PORT'] || 2022;
  const server = createHTTPServer({
    middleware: (req, res, next) => {
      cors()(req, res, next);
    },
    router: appRouter,
    createContext() {
      return {};
    },
  });
  server.listen(port);
  console.log(`TRPC server listening at port: ${port}`);
}

start();