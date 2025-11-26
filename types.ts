
export enum ToolType {
  RESOLUTION = 'resolution',
  SUBTITLE = 'subtitle',
  CROP = 'crop',
  TRIM = 'trim',
  SORA = 'sora',
  ANALYSIS = 'analysis',
  SEARCH_VIRAL = 'search_viral',
  IMAGE_GEN = 'image_gen',
}

export interface VideoFile {
  id: string;
  file: File;
  previewUrl: string;
  name: string;
  size: number;
  width?: number;
  height?: number;
  duration?: number;
}

export type ProcessingState = 'idle' | 'processing' | 'completed' | 'error';

export interface ProcessStatus {
  state: ProcessingState;
  progress: number; // 0-100
  message: string;
  error?: string;
  currentFileIndex?: number;
  totalFiles?: number;
}

export interface BatchResult {
  fileName: string;
  blob?: Blob;
  text?: string; // For SRT or Analysis Report
  url: string;
}

export interface ResolutionConfig {
  width: number;
  height: number;
  maintainAspectRatio: boolean;
}

export interface CropConfig {
  x: number;
  y: number;
  width: number;
  height: number;
}
