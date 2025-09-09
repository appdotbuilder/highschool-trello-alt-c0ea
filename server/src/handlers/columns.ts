import { db } from '../db';
import { columnsTable, boardsTable } from '../db/schema';
import { type CreateColumnInput, type UpdateColumnInput, type Column } from '../schema';
import { eq, and, asc, max } from 'drizzle-orm';

export const createColumn = async (input: CreateColumnInput, userId: number): Promise<Column> => {
  try {
    // Verify board ownership
    const board = await db.select()
      .from(boardsTable)
      .where(eq(boardsTable.id, input.board_id))
      .execute();

    if (board.length === 0) {
      throw new Error('Board not found');
    }

    if (board[0].user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // If position is not provided, set it to the end
    let position = input.position;
    if (position === undefined) {
      const maxPositionResult = await db.select({ maxPos: max(columnsTable.position) })
        .from(columnsTable)
        .where(eq(columnsTable.board_id, input.board_id))
        .execute();

      position = (maxPositionResult[0]?.maxPos ?? -1) + 1;
    }

    // Insert the column
    const result = await db.insert(columnsTable)
      .values({
        name: input.name,
        board_id: input.board_id,
        position: position
      })
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Column creation failed:', error);
    throw error;
  }
};

export const getBoardColumns = async (boardId: number, userId: number): Promise<Column[]> => {
  try {
    // Verify board ownership
    const board = await db.select()
      .from(boardsTable)
      .where(eq(boardsTable.id, boardId))
      .execute();

    if (board.length === 0) {
      throw new Error('Board not found');
    }

    if (board[0].user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Fetch columns ordered by position
    const columns = await db.select()
      .from(columnsTable)
      .where(eq(columnsTable.board_id, boardId))
      .orderBy(asc(columnsTable.position))
      .execute();

    return columns;
  } catch (error) {
    console.error('Fetching board columns failed:', error);
    throw error;
  }
};

export const updateColumn = async (input: UpdateColumnInput, userId: number): Promise<Column> => {
  try {
    // Get the column and verify ownership through board
    const columnWithBoard = await db.select({
      column: columnsTable,
      board: boardsTable
    })
      .from(columnsTable)
      .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
      .where(eq(columnsTable.id, input.id))
      .execute();

    if (columnWithBoard.length === 0) {
      throw new Error('Column not found');
    }

    if (columnWithBoard[0].board.user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Build update object with only provided fields
    const updateData: any = {
      updated_at: new Date()
    };

    if (input.name !== undefined) {
      updateData.name = input.name;
    }

    if (input.position !== undefined) {
      updateData.position = input.position;
    }

    // Update the column
    const result = await db.update(columnsTable)
      .set(updateData)
      .where(eq(columnsTable.id, input.id))
      .returning()
      .execute();

    return result[0];
  } catch (error) {
    console.error('Column update failed:', error);
    throw error;
  }
};

export const deleteColumn = async (columnId: number, userId: number): Promise<{ success: boolean }> => {
  try {
    // Get the column and verify ownership through board
    const columnWithBoard = await db.select({
      column: columnsTable,
      board: boardsTable
    })
      .from(columnsTable)
      .innerJoin(boardsTable, eq(columnsTable.board_id, boardsTable.id))
      .where(eq(columnsTable.id, columnId))
      .execute();

    if (columnWithBoard.length === 0) {
      throw new Error('Column not found');
    }

    if (columnWithBoard[0].board.user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Delete the column (cascade will handle cards)
    await db.delete(columnsTable)
      .where(eq(columnsTable.id, columnId))
      .execute();

    return { success: true };
  } catch (error) {
    console.error('Column deletion failed:', error);
    throw error;
  }
};

export const reorderColumns = async (boardId: number, columnIds: number[], userId: number): Promise<Column[]> => {
  try {
    // Verify board ownership
    const board = await db.select()
      .from(boardsTable)
      .where(eq(boardsTable.id, boardId))
      .execute();

    if (board.length === 0) {
      throw new Error('Board not found');
    }

    if (board[0].user_id !== userId) {
      throw new Error('Access denied: You do not own this board');
    }

    // Verify all columns belong to this board
    const existingColumns = await db.select()
      .from(columnsTable)
      .where(eq(columnsTable.board_id, boardId))
      .execute();

    const existingColumnIds = existingColumns.map(col => col.id);
    const invalidIds = columnIds.filter(id => !existingColumnIds.includes(id));
    
    if (invalidIds.length > 0) {
      throw new Error(`Invalid column IDs: ${invalidIds.join(', ')}`);
    }

    // Update positions for each column
    for (let i = 0; i < columnIds.length; i++) {
      await db.update(columnsTable)
        .set({ 
          position: i,
          updated_at: new Date()
        })
        .where(eq(columnsTable.id, columnIds[i]))
        .execute();
    }

    // Return the updated columns in order
    const updatedColumns = await db.select()
      .from(columnsTable)
      .where(eq(columnsTable.board_id, boardId))
      .orderBy(asc(columnsTable.position))
      .execute();

    return updatedColumns;
  } catch (error) {
    console.error('Column reordering failed:', error);
    throw error;
  }
};