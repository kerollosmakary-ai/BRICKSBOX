import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import fs from "fs";
import { normalizeArabicText } from "./arNormalize";

// Voice variants mapping (pitch, rate)
export const VOICE_VARIANTS: Record<string, { voice: string; pitch: string; rate: string }> = {
  "ar-EG-SalmaNeural-Nour": { voice: "ar-EG-SalmaNeural", pitch: "+10Hz", rate: "+0%" },
  "ar-EG-SalmaNeural-Hana": { voice: "ar-EG-SalmaNeural", pitch: "-8Hz", rate: "+0%" },
  "ar-EG-ShakirNeural-Omar": { voice: "ar-EG-ShakirNeural", pitch: "+8Hz", rate: "+0%" },
  "ar-EG-ShakirNeural-Youssef": { voice: "ar-EG-ShakirNeural", pitch: "-10Hz", rate: "+0%" },
  "ar-EG-SalmaNeural-Layla": { voice: "ar-EG-SalmaNeural", pitch: "+40Hz", rate: "+10%" },
  "ar-EG-ShakirNeural-Adam": { voice: "ar-EG-ShakirNeural", pitch: "+35Hz", rate: "+10%" },
};

export function resolveVoiceAndProsody(voiceName: string): {
  realVoice: string;
  pitch: string;
  rate: string;
  isEgyptian: boolean;
} {
  let realVoice = voiceName;
  let pitch = "+0Hz";
  let rate = "+0%";

  if (VOICE_VARIANTS[voiceName]) {
    const variant = VOICE_VARIANTS[voiceName];
    realVoice = variant.voice;
    pitch = variant.pitch;
    rate = variant.rate;
  }

  const isEgyptian = realVoice.startsWith("ar-EG-");

  if (isEgyptian) {
    if (rate === "+0%") {
      rate = "-5%";
    } else if (rate.startsWith("+")) {
      const pct = parseInt(rate.slice(1, -1), 10);
      const combined = pct - 5;
      rate = combined > 0 ? `+${combined}%` : `${combined}%`;
    }
  }

  return { realVoice, pitch, rate, isEgyptian };
}

/**
 * Synthesizes speech to an MP3 file using Edge TTS.
 */
export async function synthesizeEdgeTts(
  text: string,
  voiceName: string,
  outputPath: string
): Promise<void> {
  const { realVoice, pitch, rate, isEgyptian } = resolveVoiceAndProsody(voiceName);

  let processedText = text;
  if (isEgyptian) {
    processedText = normalizeArabicText(text);
  }

  const tts = new MsEdgeTTS();
  try {
    await tts.setMetadata(realVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(processedText, { pitch, rate });

    const outStream = fs.createWriteStream(outputPath);
    audioStream.pipe(outStream);

    await new Promise<void>((resolve, reject) => {
      outStream.on("finish", () => resolve());
      outStream.on("error", reject);
      audioStream.on("error", reject);
    });
  } finally {
    try {
      tts.close();
    } catch {}
  }
}

/**
 * Returns a readable audio stream directly from Edge TTS.
 */
export async function getEdgeTtsStream(
  text: string,
  voiceName: string
): Promise<{ stream: NodeJS.ReadableStream; cleanup: () => void }> {
  const { realVoice, pitch, rate, isEgyptian } = resolveVoiceAndProsody(voiceName);

  let processedText = text;
  if (isEgyptian) {
    processedText = normalizeArabicText(text);
  }

  const tts = new MsEdgeTTS();
  await tts.setMetadata(realVoice, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
  const { audioStream } = tts.toStream(processedText, { pitch, rate });

  return {
    stream: audioStream,
    cleanup: () => {
      try {
        tts.close();
      } catch {}
    },
  };
}
