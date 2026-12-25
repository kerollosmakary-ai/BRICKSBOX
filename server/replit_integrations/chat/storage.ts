import { db } from "../../db";
import { pgTable, serial, text, timestamp, integer } from "drizzle-orm/pg-core";
import { eq, desc } from "drizzle-orm";

const conversations = pgTable("chat_conversations", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

const messages = pgTable("chat_messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull(),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export interface IChatStorage {
  getConversation(id: number): Promise<typeof conversations.$inferSelect | undefined>;
  getAllConversations(): Promise<(typeof conversations.$inferSelect)[]>;
  createConversation(title: string): Promise<typeof conversations.$inferSelect>;
  deleteConversation(id: number): Promise<void>;
  getMessagesByConversation(conversationId: number): Promise<(typeof messages.$inferSelect)[]>;
  createMessage(conversationId: number, role: string, content: string): Promise<typeof messages.$inferSelect>;
}

type Conversation = typeof conversations.$inferSelect;
type Message = typeof messages.$inferSelect;

const memConversations = new Map<number, Conversation>();
const memMessages = new Map<number, Message>();
let memConvId = 1;
let memMsgId = 1;

export const chatStorage: IChatStorage = {
  async getConversation(id: number) {
    if (!db) return memConversations.get(id);
    try {
      const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id));
      return conversation;
    } catch {
      return memConversations.get(id);
    }
  },

  async getAllConversations() {
    if (!db) {
      return Array.from(memConversations.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
    try {
      return await db.select().from(conversations).orderBy(desc(conversations.createdAt));
    } catch {
      return Array.from(memConversations.values()).sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
    }
  },

  async createConversation(title: string) {
    if (!db) {
      const conv: Conversation = { id: memConvId++, title, createdAt: new Date() };
      memConversations.set(conv.id, conv);
      return conv;
    }
    try {
      const [conversation] = await db.insert(conversations).values({ title }).returning();
      return conversation;
    } catch {
      const conv: Conversation = { id: memConvId++, title, createdAt: new Date() };
      memConversations.set(conv.id, conv);
      return conv;
    }
  },

  async deleteConversation(id: number) {
    if (!db) {
      memConversations.delete(id);
      for (const [mId, m] of Array.from(memMessages.entries())) {
        if (m.conversationId === id) memMessages.delete(mId);
      }
      return;
    }
    try {
      await db.delete(messages).where(eq(messages.conversationId, id));
      await db.delete(conversations).where(eq(conversations.id, id));
    } catch {
      memConversations.delete(id);
      for (const [mId, m] of Array.from(memMessages.entries())) {
        if (m.conversationId === id) memMessages.delete(mId);
      }
    }
  },

  async getMessagesByConversation(conversationId: number) {
    if (!db) {
      return Array.from(memMessages.values())
        .filter((m) => m.conversationId === conversationId)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
    try {
      return await db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
    } catch {
      return Array.from(memMessages.values())
        .filter((m) => m.conversationId === conversationId)
        .sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
    }
  },

  async createMessage(conversationId: number, role: string, content: string) {
    if (!db) {
      const msg: Message = { id: memMsgId++, conversationId, role, content, createdAt: new Date() };
      memMessages.set(msg.id, msg);
      return msg;
    }
    try {
      const [message] = await db.insert(messages).values({ conversationId, role, content }).returning();
      return message;
    } catch {
      const msg: Message = { id: memMsgId++, conversationId, role, content, createdAt: new Date() };
      memMessages.set(msg.id, msg);
      return msg;
    }
  },
};
