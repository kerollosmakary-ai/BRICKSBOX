import { db } from "./db";
import {
  audioGenerations,
  type InsertAudioGeneration,
  type AudioGeneration
} from "@shared/schema";
import { desc, eq, inArray, lt } from "drizzle-orm";

export interface IStorage {
  getAudioGenerations(): Promise<AudioGeneration[]>;
  createAudioGeneration(audio: InsertAudioGeneration): Promise<AudioGeneration>;
  deleteAudioGeneration(id: number): Promise<AudioGeneration | null>;
  deleteSelectedAudioGenerations(ids: number[]): Promise<AudioGeneration[]>;
  deleteAllAudioGenerations(): Promise<AudioGeneration[]>;
  deleteOldAudioGenerations(olderThanMs: number): Promise<AudioGeneration[]>;
}

export class MemStorage implements IStorage {
  private audioMap = new Map<number, AudioGeneration>();
  private currentId = 1;

  async getAudioGenerations(): Promise<AudioGeneration[]> {
    return Array.from(this.audioMap.values()).sort(
      (a, b) => {
        const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return timeB - timeA;
      }
    );
  }

  async createAudioGeneration(audio: InsertAudioGeneration): Promise<AudioGeneration> {
    const id = this.currentId++;
    const generation: AudioGeneration = {
      id,
      text: audio.text,
      audioUrl: audio.audioUrl,
      language: audio.language ?? "ar",
      voiceCloned: audio.voiceCloned ?? false,
      voiceName: audio.voiceName ?? null,
      createdAt: new Date(),
    };
    this.audioMap.set(id, generation);
    return generation;
  }

  async deleteAudioGeneration(id: number): Promise<AudioGeneration | null> {
    const item = this.audioMap.get(id) ?? null;
    if (item) {
      this.audioMap.delete(id);
    }
    return item;
  }

  async deleteSelectedAudioGenerations(ids: number[]): Promise<AudioGeneration[]> {
    const deleted: AudioGeneration[] = [];
    for (const id of ids) {
      const item = this.audioMap.get(id);
      if (item) {
        this.audioMap.delete(id);
        deleted.push(item);
      }
    }
    return deleted;
  }

  async deleteAllAudioGenerations(): Promise<AudioGeneration[]> {
    const all = Array.from(this.audioMap.values());
    this.audioMap.clear();
    return all;
  }

  async deleteOldAudioGenerations(olderThanMs: number): Promise<AudioGeneration[]> {
    const cutoff = Date.now() - olderThanMs;
    const deleted: AudioGeneration[] = [];
    for (const [id, item] of Array.from(this.audioMap.entries())) {
      const time = item.createdAt ? new Date(item.createdAt).getTime() : 0;
      if (time < cutoff) {
        this.audioMap.delete(id);
        deleted.push(item);
      }
    }
    return deleted;
  }
}

export class DatabaseStorage implements IStorage {
  private memFallback = new MemStorage();

  async getAudioGenerations(): Promise<AudioGeneration[]> {
    if (!db) return this.memFallback.getAudioGenerations();
    try {
      return await db.select().from(audioGenerations).orderBy(desc(audioGenerations.createdAt));
    } catch (err) {
      console.warn("[storage] DB query failed, using memory store:", err);
      return this.memFallback.getAudioGenerations();
    }
  }

  async createAudioGeneration(audio: InsertAudioGeneration): Promise<AudioGeneration> {
    if (!db) return this.memFallback.createAudioGeneration(audio);
    try {
      const [generation] = await db.insert(audioGenerations).values(audio).returning();
      return generation;
    } catch (err) {
      console.warn("[storage] DB insert failed, saving to memory store:", err);
      return this.memFallback.createAudioGeneration(audio);
    }
  }

  async deleteAudioGeneration(id: number): Promise<AudioGeneration | null> {
    if (!db) return this.memFallback.deleteAudioGeneration(id);
    try {
      const [deleted] = await db
        .delete(audioGenerations)
        .where(eq(audioGenerations.id, id))
        .returning();
      return deleted ?? null;
    } catch (err) {
      console.warn("[storage] DB delete failed, using memory store:", err);
      return this.memFallback.deleteAudioGeneration(id);
    }
  }

  async deleteSelectedAudioGenerations(ids: number[]): Promise<AudioGeneration[]> {
    if (ids.length === 0) return [];
    if (!db) return this.memFallback.deleteSelectedAudioGenerations(ids);
    try {
      const deleted = await db
        .delete(audioGenerations)
        .where(inArray(audioGenerations.id, ids))
        .returning();
      return deleted;
    } catch (err) {
      console.warn("[storage] DB deleteSelected failed, using memory store:", err);
      return this.memFallback.deleteSelectedAudioGenerations(ids);
    }
  }

  async deleteAllAudioGenerations(): Promise<AudioGeneration[]> {
    if (!db) return this.memFallback.deleteAllAudioGenerations();
    try {
      const deleted = await db.delete(audioGenerations).returning();
      return deleted;
    } catch (err) {
      console.warn("[storage] DB deleteAll failed, using memory store:", err);
      return this.memFallback.deleteAllAudioGenerations();
    }
  }

  async deleteOldAudioGenerations(olderThanMs: number): Promise<AudioGeneration[]> {
    if (!db) return this.memFallback.deleteOldAudioGenerations(olderThanMs);
    try {
      const cutoff = new Date(Date.now() - olderThanMs);
      const deleted = await db
        .delete(audioGenerations)
        .where(lt(audioGenerations.createdAt, cutoff))
        .returning();
      return deleted;
    } catch (err) {
      console.warn("[storage] DB deleteOld failed, using memory store:", err);
      return this.memFallback.deleteOldAudioGenerations(olderThanMs);
    }
  }
}

export const storage = new DatabaseStorage();
