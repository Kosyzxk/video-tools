
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { VideoFile, ProcessStatus, BatchResult } from '../types';
import { Button } from '../components/ui/Button';
import { Download, Play, Pause, CheckCircle, Scissors, Layers, RotateCcw, ChevronRight } from 'lucide-react';
import JSZip from 'jszip';

interface TrimToolProps {
  videoFiles: VideoFile[];
}

interface TrimSetting {
  start: number; // Seconds to remove from start
  end: number;   // Seconds to remove from end
}

// Helper to format time
const formatTime = (seconds: number) => {
  if (!seconds || isNaN(seconds)) return "0s";
  return `${seconds.toFixed(1)}s`;
};

export const TrimTool: React.FC<TrimToolProps> = ({ videoFiles }) => {
  // Global & Local Settings
  const [globalTrim, setGlobalTrim] = useState<TrimSetting>({ start: 0, end: 0 });
  const [trimSettings, setTrimSettings] = useState<Record<string, TrimSetting>>({});
  
  // Selection & Preview
  const [selectedFileId, setSelectedFileId] = useState<string>(videoFiles[0]?.id || '');
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Processing
  const [status, setStatus] = useState<ProcessStatus>({
    state: 'idle',
    progress: 0,
    message: '',
    currentFileIndex: 0,
    totalFiles: videoFiles.length
  });
  const [results, setResults] = useState<BatchResult[]>([]);

  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animationFrameRef = useRef<number | null>(null);

  // Init Settings
  useEffect(() => {
    const initialSettings: Record<string, TrimSetting> = {};
    videoFiles.forEach(f => {
        initialSettings[f.id] = { start: 0, end: 0 };
    });
    setTrimSettings(initialSettings);
    if (videoFiles.length > 0 && !selectedFileId) setSelectedFileId(videoFiles[0].id);
    setResults([]);
    setStatus(prev => ({ ...prev, state: 'idle', message: '', progress: 0 }));
  }, [videoFiles]);

  // Handle Global Apply
  const applyGlobalSettings = () => {
      const newSettings: Record<string, TrimSetting> = {};
      videoFiles.forEach(f => {
          newSettings[f.id] = { ...globalTrim };
      });
      setTrimSettings(newSettings);
  };

  // Handle Individual Change
  const updateSetting = (id: string, field: 'start' | 'end', value: number) => {
      setTrimSettings(prev => ({
          ...prev,
          [id]: { ...prev[id], [field]: Math.max(0, value) }
      }));
  };

  // --- Player Logic ---
  const selectedFile = videoFiles.find(f => f.id === selectedFileId);
  const currentSettings = trimSettings[selectedFileId] || { start: 0, end: 0 };

  // Calculate effective duration logic
  const effectiveStartTime = currentSettings.start;
  const effectiveEndTime = Math.max(effectiveStartTime, duration - currentSettings.end);

  const togglePlay = () => {
      const video = videoRef.current;
      if (!video) return;
      if (video.paused) {
          // If we are at the "end" (virtually), seek to start
          if (video.currentTime >= effectiveEndTime - 0.1) {
              video.currentTime = effectiveStartTime;
          }
          video.play();
          setIsPlaying(true);
      } else {
          video.pause();
          setIsPlaying(false);
      }
  };

  const draw = useCallback(() => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;

      // Loop check
      if (!video.paused) {
          // Auto-stop at trim end
          if (video.currentTime >= effectiveEndTime) {
              video.pause();
              video.currentTime = effectiveStartTime; // Loop back to start
              setIsPlaying(false);
          }
      }

      const ctx = canvas.getContext('2d');
      if (ctx) {
          if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
          if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      }

      setCurrentTime(video.currentTime);

      if (!video.paused && !video.ended) {
          animationFrameRef.current = requestAnimationFrame(draw);
      }
  }, [effectiveEndTime, effectiveStartTime]);

  useEffect(() => {
      const video = videoRef.current;
      if (!video) return;

      const onTimeUpdate = () => setCurrentTime(video.currentTime);
      const onLoadedMetadata = () => {
          setDuration(video.duration);
          // Initial seek to trim start
          if (video.currentTime < trimSettings[selectedFileId]?.start) {
              video.currentTime = trimSettings[selectedFileId]?.start;
          }
          draw();
      };
      const onPlay = () => { setIsPlaying(true); draw(); };
      const onPause = () => { setIsPlaying(false); if(animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current); };

      video.addEventListener('timeupdate', onTimeUpdate);
      video.addEventListener('loadedmetadata', onLoadedMetadata);
      video.addEventListener('play', onPlay);
      video.addEventListener('pause', onPause);

      return () => {
          video.removeEventListener('timeupdate', onTimeUpdate);
          video.removeEventListener('loadedmetadata', onLoadedMetadata);
          video.removeEventListener('play', onPlay);
          video.removeEventListener('pause', onPause);
          if(animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current);
      };
  }, [draw, selectedFileId, trimSettings]); // Re-bind when selection changes

  // Ensure video seeks when switching files or changing start time
  useEffect(() => {
      const video = videoRef.current;
      if (video && !isPlaying) {
          if (video.currentTime < currentSettings.start || video.currentTime > (duration - currentSettings.end)) {
              video.currentTime = currentSettings.start;
          }
      }
  }, [currentSettings.start, selectedFileId, duration]);


  // --- Batch Processing ---
  const processSingleVideo = async (file: VideoFile, settings: TrimSetting): Promise<BatchResult> => {
      return new Promise((resolve, reject) => {
          const tempVideo = document.createElement('video');
          const tempCanvas = document.createElement('canvas');
          let stream: MediaStream | null = null;
          let recorder: MediaRecorder | null = null;
          let drawRequestId: number | null = null;
          let audioContext: AudioContext | null = null;

          const timeoutId = setTimeout(() => { cleanup(); reject(new Error("Timeout")); }, 120000);

          const cleanup = () => {
              clearTimeout(timeoutId);
              if (drawRequestId) cancelAnimationFrame(drawRequestId);
              if (stream) stream.getTracks().forEach(t => t.stop());
              if (recorder && recorder.state !== 'inactive') recorder.stop();
              tempVideo.pause(); tempVideo.removeAttribute('src'); tempVideo.load(); tempVideo.remove(); tempCanvas.remove();
              if (audioContext && audioContext.state !== 'closed') audioContext.close().catch(console.error);
          };

          tempVideo.autoplay = true; tempVideo.muted = false; tempVideo.playsInline = true; tempVideo.crossOrigin = "anonymous";
          tempVideo.onloadeddata = async () => {
              try {
                  const vidDuration = file.duration || tempVideo.duration;
                  const start = settings.start;
                  const end = Math.max(start + 0.1, vidDuration - settings.end);

                  if (start >= vidDuration || end <= start) {
                      cleanup();
                      // Skip invalid trims gracefully
                      return resolve({ fileName: `skipped-${file.name}`, url: '' }); 
                  }

                  tempCanvas.width = file.width || tempVideo.videoWidth;
                  tempCanvas.height = file.height || tempVideo.videoHeight;
                  const ctx = tempCanvas.getContext('2d');
                  
                  stream = tempCanvas.captureStream(30);
                  audioContext = new AudioContext();
                  const source = audioContext.createMediaElementSource(tempVideo);
                  const dest = audioContext.createMediaStreamDestination();
                  source.connect(dest);
                  if (dest.stream.getAudioTracks().length > 0) stream.addTrack(dest.stream.getAudioTracks()[0]);

                  const mimeTypes = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264', 'video/webm'];
                  const selectedMime = mimeTypes.find(type => MediaRecorder.isTypeSupported(type)) || 'video/webm';
                  const targetBitrate = Math.max((file.size * 8) / (file.duration || 1), 2500000);

                  recorder = new MediaRecorder(stream, { mimeType: selectedMime, videoBitsPerSecond: targetBitrate });
                  const chunks: Blob[] = [];
                  recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
                  recorder.onstop = () => {
                      const blob = new Blob(chunks, { type: selectedMime });
                      const url = URL.createObjectURL(blob);
                      cleanup();
                      resolve({ fileName: `trimmed-${file.name.split('.')[0]}.mp4`, blob, url });
                  };

                  tempVideo.currentTime = start;

                  const checkTime = () => {
                      if (tempVideo.paused || tempVideo.ended || tempVideo.currentTime >= end) {
                          if (recorder?.state === 'recording') recorder.stop();
                          return;
                      }
                      ctx?.drawImage(tempVideo, 0, 0, tempCanvas.width, tempCanvas.height);
                      drawRequestId = requestAnimationFrame(checkTime);
                  };

                  await tempVideo.play();
                  recorder.start();
                  checkTime();
              } catch(e) { cleanup(); reject(e); }
          };
          tempVideo.onerror = () => { cleanup(); reject(new Error("Video error")); };
          tempVideo.src = file.previewUrl;
      });
  };

  const startBatchProcessing = async () => {
      setStatus({ state: 'processing', progress: 0, message: '初始化...', currentFileIndex: 0, totalFiles: videoFiles.length });
      setResults([]);
      const tempResults: BatchResult[] = [];

      for (let i = 0; i < videoFiles.length; i++) {
          const file = videoFiles[i];
          const settings = trimSettings[file.id] || { start: 0, end: 0 };
          
          // Skip processing if no trim needed? No, user might want to just re-encode or process all.
          // But if settings are 0, it just copies.
          
          setStatus(prev => ({ ...prev, currentFileIndex: i + 1, message: `正在剪辑 (${i+1}/${videoFiles.length}): ${file.name}` }));
          try {
              if (i > 0) await new Promise(r => setTimeout(r, 500));
              const res = await processSingleVideo(file, settings);
              if (res.url) {
                  tempResults.push(res);
                  setResults([...tempResults]);
              }
          } catch (e) { console.error(e); }
      }
      setStatus(prev => ({ ...prev, state: 'completed', message: '完成！' }));
  };

  const downloadAll = async () => {
      if (results.length === 0) return;
      if (results.length === 1) { const a = document.createElement('a'); a.href = results[0].url; a.download = results[0].fileName; a.click(); return; }
      const zip = new JSZip(); results.forEach(res => { if(res.blob) zip.file(res.fileName, res.blob); });
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a'); a.href = url; a.download = "batch_trimmed_videos.zip"; a.click();
  };

  return (
    <div className="flex flex-col h-[calc(100vh-250px)] min-h-[600px]">
        {/* Top Bar: Global Settings */}
        <div className="bg-surface border-b border-slate-700 px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
            <div className="flex items-center">
                <div className="p-2 bg-pink-500/20 rounded-lg text-pink-400 mr-4"><Scissors size={20}/></div>
                <div>
                    <h3 className="text-lg font-medium text-white">批量剪辑</h3>
                    <p className="text-xs text-slate-400">单独调整每个视频，或使用全局设置。</p>
                </div>
            </div>
            <div className="flex items-center space-x-4 bg-slate-800/50 p-2 rounded-lg border border-slate-700">
                <span className="text-xs text-slate-400 font-medium px-2">全局设置:</span>
                <div className="flex items-center space-x-2">
                    <label className="text-xs text-slate-400">去头</label>
                    <input type="number" min="0" step="0.5" value={globalTrim.start} onChange={e => setGlobalTrim({...globalTrim, start: parseFloat(e.target.value)})} className="w-16 bg-slate-900 border border-slate-600 rounded px-2 py-1 text-white text-sm text-center"/>
                </div>
                <div className="flex items-center space-x-2">
                    <label className="text-xs text-slate-400">去尾</label>
                    <input type="number" min="0" step="0.5" value={globalTrim.end} onChange={e => setGlobalTrim({...globalTrim, end: parseFloat(e.target.value)})} className="w-16 bg-slate-900 border border-slate-600 rounded px-2 py-1 text-white text-sm text-center"/>
                </div>
                <button onClick={applyGlobalSettings} className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-3 py-1.5 rounded transition-colors">应用到所有</button>
            </div>
            <div className="flex space-x-3">
                <Button onClick={startBatchProcessing} disabled={status.state === 'processing'} isLoading={status.state === 'processing'} className="bg-pink-600 hover:bg-pink-700" icon={<Layers size={16}/>}>开始批量剪辑</Button>
                {status.state === 'completed' && <Button onClick={downloadAll} variant="primary" icon={<Download size={16}/>}>下载结果</Button>}
            </div>
        </div>

        <div className="flex-1 bg-background/50 border-x border-b border-slate-700 rounded-b-xl flex overflow-hidden">
            {/* Left: File List with Individual Controls */}
            <div className="w-80 border-r border-slate-700 bg-surface/30 flex flex-col shrink-0">
                <div className="p-3 border-b border-slate-700 text-xs font-medium text-slate-400 uppercase tracking-wider flex justify-between">
                    <span>视频列表</span>
                    <span>剪辑参数 (秒)</span>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar">
                    {videoFiles.map((file) => {
                        const settings = trimSettings[file.id] || { start: 0, end: 0 };
                        const isProcessing = status.state === 'processing' && videoFiles[status.currentFileIndex! - 1]?.id === file.id;
                        const isDone = results.some(r => r.fileName.includes(file.name.split('.')[0])); // Approx check

                        return (
                            <div 
                                key={file.id}
                                onClick={() => setSelectedFileId(file.id)}
                                className={`p-3 border-b border-slate-800 transition-colors cursor-pointer
                                    ${selectedFileId === file.id ? 'bg-pink-500/10 border-l-2 border-l-pink-500' : 'hover:bg-slate-800/50 border-l-2 border-l-transparent'}
                                `}
                            >
                                <div className="flex justify-between items-center mb-2">
                                    <span className={`text-sm truncate w-40 ${selectedFileId === file.id ? 'text-pink-400' : 'text-slate-300'}`}>{file.name}</span>
                                    {isDone && <CheckCircle size={14} className="text-green-500"/>}
                                    {isProcessing && <span className="w-2 h-2 bg-pink-500 rounded-full animate-pulse"/>}
                                </div>
                                <div className="flex items-center space-x-2">
                                    <div className="flex-1 flex items-center bg-slate-900 rounded border border-slate-700 px-2 py-1">
                                        <span className="text-[10px] text-slate-500 mr-1">头</span>
                                        <input 
                                            type="number" min="0" step="0.1" 
                                            value={settings.start}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) => updateSetting(file.id, 'start', parseFloat(e.target.value))}
                                            className="w-full bg-transparent text-xs text-white outline-none text-right"
                                        />
                                    </div>
                                    <div className="flex-1 flex items-center bg-slate-900 rounded border border-slate-700 px-2 py-1">
                                        <span className="text-[10px] text-slate-500 mr-1">尾</span>
                                        <input 
                                            type="number" min="0" step="0.1" 
                                            value={settings.end}
                                            onClick={(e) => e.stopPropagation()}
                                            onChange={(e) => updateSetting(file.id, 'end', parseFloat(e.target.value))}
                                            className="w-full bg-transparent text-xs text-white outline-none text-right"
                                        />
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>

            {/* Right: Preview */}
            <div className="flex-1 bg-black relative flex flex-col">
                <div className="flex-1 relative flex items-center justify-center overflow-hidden p-4">
                    {selectedFile ? (
                        <div className="relative w-full h-full flex items-center justify-center">
                            <canvas ref={canvasRef} className="max-w-full max-h-full object-contain absolute z-10 pointer-events-none"/>
                            <video 
                                ref={videoRef}
                                src={selectedFile.previewUrl} 
                                className="hidden" // Hide raw video, draw on canvas
                                playsInline
                                muted={false}
                            />
                            {/* Preview Overlay Info */}
                            <div className="absolute bottom-4 left-4 bg-black/60 backdrop-blur px-3 py-1.5 rounded-lg border border-white/10 flex items-center space-x-4 z-20">
                                <div className="flex flex-col">
                                    <span className="text-[10px] text-slate-400">原始时长</span>
                                    <span className="text-xs font-mono text-white">{formatTime(duration)}</span>
                                </div>
                                <div className="h-6 w-px bg-white/10"></div>
                                <div className="flex flex-col">
                                    <span className="text-[10px] text-pink-400">剪辑后时长</span>
                                    <span className="text-xs font-mono text-white">
                                        {formatTime(Math.max(0, duration - currentSettings.start - currentSettings.end))}
                                    </span>
                                </div>
                            </div>
                            
                            {!isPlaying && (
                                <button onClick={togglePlay} className="absolute z-30 p-4 bg-white/10 backdrop-blur-sm rounded-full text-white hover:bg-white/20 transition-all hover:scale-105">
                                    <Play size={32} fill="currentColor" className="ml-1"/>
                                </button>
                            )}
                        </div>
                    ) : (
                        <div className="text-slate-600">请选择视频</div>
                    )}
                </div>

                {/* Simple Timeline Bar for Visualizing Trim */}
                {selectedFile && (
                    <div className="h-12 bg-surface border-t border-slate-700 px-4 flex items-center space-x-4 shrink-0">
                        <button onClick={togglePlay} className="text-slate-200 hover:text-pink-400">
                            {isPlaying ? <Pause size={20} fill="currentColor"/> : <Play size={20} fill="currentColor"/>}
                        </button>
                        <div className="flex-1 relative h-6 bg-slate-800 rounded overflow-hidden">
                            {/* Track */}
                            <div className="absolute inset-0 flex items-center px-2">
                                <div className="w-full h-1 bg-slate-700 rounded-full"></div>
                            </div>
                            {/* Trimmed Areas (Red) */}
                            <div 
                                className="absolute top-0 bottom-0 left-0 bg-red-500/20 border-r border-red-500/50 flex items-center justify-center"
                                style={{ width: `${(currentSettings.start / duration) * 100}%` }}
                            >
                                <span className="text-[10px] text-red-300 hidden sm:block">去掉</span>
                            </div>
                            <div 
                                className="absolute top-0 bottom-0 right-0 bg-red-500/20 border-l border-red-500/50 flex items-center justify-center"
                                style={{ width: `${(currentSettings.end / duration) * 100}%` }}
                            >
                                <span className="text-[10px] text-red-300 hidden sm:block">去掉</span>
                            </div>
                            
                            {/* Playhead */}
                            <div 
                                className="absolute top-0 bottom-0 w-0.5 bg-white z-10 transition-all duration-75 ease-linear"
                                style={{ left: `${(currentTime / duration) * 100}%` }}
                            />
                        </div>
                        <span className="text-xs font-mono text-slate-400 w-12 text-right">
                            {formatTime(currentTime)}
                        </span>
                    </div>
                )}
            </div>
        </div>
    </div>
  );
};
