declare module 'sherpa-onnx-node' {
  export interface OfflineTtsKokoroConfig {
    model: string;
    voices: string;
    tokens: string;
    dataDir?: string;
    dictDir?: string;
    lexicon?: string;
    lengthScale?: number;
    lang?: string;
  }

  export interface OfflineTtsConfig {
    model: {
      kokoro?: OfflineTtsKokoroConfig;
      numThreads?: number;
      debug?: number;
      provider?: string;
    };
    maxNumSentences?: number;
  }

  export interface GeneratedAudio {
    samples: Float32Array;
    sampleRate: number;
  }

  export interface TtsGenerateRequest {
    text: string;
    sid: number;
    speed?: number;
    generationConfig?: {
      speed?: number;
      phonemeCodepoints?: number[][];
    };
  }

  export class OfflineTts {
    sampleRate: number;
    numSpeakers: number;
    lang: string;
    constructor(config: OfflineTtsConfig);
    static createAsync(config: OfflineTtsConfig): Promise<OfflineTts>;
    generate(req: TtsGenerateRequest): GeneratedAudio;
    generateAsync(req: TtsGenerateRequest): Promise<GeneratedAudio>;
  }

  export function writeWave(filename: string, data: GeneratedAudio): void;

  const sherpaOnnx: {
    OfflineTts: typeof OfflineTts;
    writeWave: typeof writeWave;
  };
  export default sherpaOnnx;
}
