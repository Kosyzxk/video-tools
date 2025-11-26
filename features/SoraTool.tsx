
import React, { useState, useRef, useEffect, useCallback } from 'react';
import { VideoFile, ProcessStatus, BatchResult } from '../types';
import { generateSubtitles } from '../services/geminiService';
import { Button } from '../components/ui/Button';
import { Download, Sparkles, Layers, Palette, CheckCircle, Play, Pause, ChevronRight, Volume2, VolumeX, Monitor, ZoomIn, ZoomOut, Plus, Trash2, GripVertical, FileText, X, Copy, RefreshCw, AlertCircle, Magnet, CopyCheck } from 'lucide-react';
import JSZip from 'jszip';

interface SoraToolProps {
  videoFiles: VideoFile[];
}

interface SubtitleStyle {
  fontSize: number;
  bottomOffset: number;
  textColor: string;
  strokeColor: string;
  strokeWidth: number;
  fontFamily: string;
  shadowColor: string;
  shadowBlur: number;
  shadowOffsetX: number;
  shadowOffsetY: number;
  animation: 'none' | 'fade' | 'pop' | 'slideUp';
}

interface SubtitleItem {
  id: number;
  startTime: number;
  endTime: number;
  text: string;
  style?: Partial<SubtitleStyle>; // Individual override
}

interface TranscriptionData {
  file: VideoFile;
  subtitles: SubtitleItem[];
  isAnalyzed: boolean;
  error?: string;
}

interface ResolutionConfig {
  width: number;
  height: number;
}

const FONT_OPTIONS = [
  { label: '系统默认', value: 'Arial, sans-serif' },
  { label: '黑体', value: '"SimHei", "Microsoft YaHei", sans-serif' },
  { label: '宋体', value: '"SimSun", serif' },
  { label: '楷体', value: '"KaiTi", serif' },
  { label: '粗体冲击', value: 'Impact, fantasy' },
  { label: '圆体', value: '"YouYuan", sans-serif' },
];

const ANIMATION_OPTIONS = [
  { label: '无动画', value: 'none' },
  { label: '淡入', value: 'fade' },
  { label: '弹跳入场', value: 'pop' },
  { label: '向上浮现', value: 'slideUp' },
];

const formatDisplayTime = (seconds: number) => {
  if (!seconds || isNaN(seconds)) return "00:00.000";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  const ms = Math.floor((seconds % 1) * 1000);
  return `${m}:${s.toString().padStart(2, '0')}.${ms.toString().padStart(3, '0')}`;
};

const parseSRT = (srtData: string): SubtitleItem[] => {
  const pattern = /(\d+)\n(\d{2}:\d{2}:\d{2},\d{3}) --> (\d{2}:\d{2}:\d{2},\d{3})\n((?:.|\n)*?)(?=\n\n|\n*$)/g;
  const result: SubtitleItem[] = [];
  let match;
  const timeToSeconds = (t: string) => {
    const [h, m, s] = t.split(':');
    const [sec, ms] = s.split(',');
    return parseInt(h) * 3600 + parseInt(m) * 60 + parseInt(sec) + parseInt(ms) / 1000;
  };
  while ((match = pattern.exec(srtData)) !== null) {
    result.push({
      id: parseInt(match[1]),
      startTime: timeToSeconds(match[2]),
      endTime: timeToSeconds(match[3]),
      text: match[4].trim().replace(/\n/g, ' '), 
    });
  }
  return result;
};

export const SoraTool: React.FC<SoraToolProps> = ({ videoFiles }) => {
  const [globalStyle, setGlobalStyle] = useState<SubtitleStyle>({ 
      fontSize: 48, bottomOffset: 80, textColor: '#ffffff', strokeColor: '#000000', strokeWidth: 4, fontFamily: 'Arial, sans-serif',
      shadowColor: 'rgba(0,0,0,0.5)', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, animation: 'none' 
  });
  const [resConfig, setResConfig] = useState<ResolutionConfig>({ width: 1080, height: 1920 });

  const [phase, setPhase] = useState<'setup' | 'analyzing' | 'review' | 'config' | 'processing' | 'completed'>('setup');
  const [transcriptions, setTranscriptions] = useState<TranscriptionData[]>([]);
  const [currentReviewIndex, setCurrentReviewIndex] = useState(0);
  const [selectedSubtitleId, setSelectedSubtitleId] = useState<number | null>(null);
  const [showTranscriptModal, setShowTranscriptModal] = useState(false);

  const [zoom, setZoom] = useState(100);
  const timelineRef = useRef<HTMLDivElement>(null);
  const [isDraggingSubtitle, setIsDraggingSubtitle] = useState<{ id: number, type: 'move' | 'resize-left' | 'resize-right', startX: number, originalStart: number, originalEnd: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);
  const [snapEnabled, setSnapEnabled] = useState(true);

  const [status, setStatus] = useState<ProcessStatus>({ state: 'idle', progress: 0, message: '', currentFileIndex: 0, totalFiles: videoFiles.length });
  const [results, setResults] = useState<BatchResult[]>([]);

  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [isDraggingProgress, setIsDraggingProgress] = useState(false);
  const animationFrameRef = useRef<number | null>(null);

  useEffect(() => {
    if (videoFiles.length === 0) return;
    setTranscriptions(videoFiles.map(f => ({ file: f, subtitles: [], isAnalyzed: false })));
    setPhase('setup');
    setResults([]);
    setCurrentReviewIndex(0);
    setCurrentTime(0);
    setDuration(0);
  }, [videoFiles]);

  const analyzeFile = async (index: number, currentData: TranscriptionData[]) => {
      const file = currentData[index].file;
      setStatus(prev => ({ ...prev, currentFileIndex: index + 1, message: `正在识别: ${file.name}` }));
      try {
        const srtText = await generateSubtitles(file.file, () => {});
        const parsed = parseSRT(srtText);
        const updated = [...currentData];
        updated[index] = { ...updated[index], subtitles: parsed, isAnalyzed: true, error: undefined };
        setTranscriptions(updated);
      } catch (error: any) {
        const updated = [...currentData];
        updated[index] = { ...updated[index], isAnalyzed: true, error: "识别失败" };
        setTranscriptions(updated);
      }
  };

  const startAnalysis = async () => {
    setPhase('analyzing');
    setStatus({ state: 'processing', progress: 0, message: '开始 AI 分析...', currentFileIndex: 0, totalFiles: videoFiles.length });
    let currentData = [...transcriptions];
    for (let i = 0; i < videoFiles.length; i++) {
       if (currentData[i].isAnalyzed && !currentData[i].error) continue;
       if (i > 0) await new Promise(r => setTimeout(r, 1000));
       await analyzeFile(i, currentData);
    }
    setStatus(prev => ({ ...prev, state: 'idle', message: '分析完成' }));
    setPhase('review');
  };

  const handleRetrySingle = async (e: React.MouseEvent, index: number) => {
      e.stopPropagation();
      if (status.state === 'processing') return;
      const updated = [...transcriptions];
      updated[index].isAnalyzed = false; updated[index].error = undefined; updated[index].subtitles = [];
      setTranscriptions(updated);
      setStatus({ state: 'processing', progress: 0, message: '重试中...', currentFileIndex: 1, totalFiles: 1 });
      await analyzeFile(index, updated);
      setStatus({ state: 'idle', progress: 0, message: '', currentFileIndex: 0, totalFiles: videoFiles.length });
  };

  const handleSubtitleChange = (id: number, changes: Partial<SubtitleItem>) => {
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const idx = subs.findIndex(s => s.id === id);
      if (idx !== -1) { subs[idx] = { ...subs[idx], ...changes }; setTranscriptions(updated); }
  };

  const handleIndividualStyleChange = (changes: Partial<SubtitleStyle>) => {
      if (!selectedSubtitleId) return;
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const idx = subs.findIndex(s => s.id === selectedSubtitleId);
      if (idx !== -1) {
          const currentOverride = subs[idx].style || {};
          subs[idx].style = { ...currentOverride, ...changes };
          setTranscriptions(updated);
      }
  };

  const resetIndividualStyle = () => {
      if (!selectedSubtitleId) return;
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const idx = subs.findIndex(s => s.id === selectedSubtitleId);
      if (idx !== -1) {
          delete subs[idx].style;
          setTranscriptions(updated);
      }
  };

  const applyIndividualStyleToAll = () => {
      if (!selectedSubtitleId) return;
      const selectedSub = transcriptions[currentReviewIndex]?.subtitles.find(s => s.id === selectedSubtitleId);
      if (!selectedSub) return;
      
      // Merge individual style into global
      const newGlobal = { ...globalStyle, ...(selectedSub.style || {}) };
      setGlobalStyle(newGlobal);

      // Clear all individual overrides since global now matches
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles.map(s => {
          const { style, ...rest } = s;
          return rest;
      });
      updated[currentReviewIndex].subtitles = subs;
      setTranscriptions(updated);
  };

  const handleDeleteSubtitle = (id: number) => {
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const idx = subs.findIndex(s => s.id === id);
      if (idx !== -1) { subs.splice(idx, 1); setTranscriptions(updated); setSelectedSubtitleId(null); }
  };

  const handleAddSubtitle = () => {
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const start = currentTime;
      const end = Math.min(currentTime + 2, duration);
      const newSub = { id: Date.now(), startTime: start, endTime: end, text: "新字幕" };
      subs.push(newSub);
      setTranscriptions(updated);
      setSelectedSubtitleId(newSub.id);
  };

  const handleTimelineMouseDown = (e: React.MouseEvent, sub: SubtitleItem, type: 'move' | 'resize-left' | 'resize-right') => {
      e.stopPropagation();
      setIsDraggingSubtitle({ id: sub.id, type, startX: e.clientX, originalStart: sub.startTime, originalEnd: sub.endTime });
      setSelectedSubtitleId(sub.id);
  };

  const handleScrubStart = (e: React.MouseEvent) => {
      e.preventDefault();
      setIsScrubbing(true);
      updateTimeFromMouse(e.clientX);
  };

  const updateTimeFromMouse = useCallback((clientX: number) => {
      if (!timelineRef.current) return;
      const rect = timelineRef.current.getBoundingClientRect();
      const relativeX = clientX - rect.left + timelineRef.current.scrollLeft;
      const newTime = Math.max(0, Math.min(relativeX / zoom, duration));
      setCurrentTime(newTime);
      if (previewVideoRef.current) previewVideoRef.current.currentTime = newTime;
  }, [zoom, duration]);

  // Snapping Helper
  const getSnapTime = (targetTime: number, ignoreId: number, subtitles: SubtitleItem[]): number => {
      if (!snapEnabled) return targetTime;
      const SNAP_THRESHOLD = 0.2;
      let closestDiff = SNAP_THRESHOLD;
      let snappedTime = targetTime;

      if (Math.abs(targetTime) < SNAP_THRESHOLD) return 0;
      if (Math.abs(targetTime - duration) < SNAP_THRESHOLD) return duration;

      subtitles.forEach(other => {
          if (other.id === ignoreId) return;
          
          const diffStart = Math.abs(targetTime - other.startTime);
          if (diffStart < closestDiff) { closestDiff = diffStart; snappedTime = other.startTime; }

          const diffEnd = Math.abs(targetTime - other.endTime);
          if (diffEnd < closestDiff) { closestDiff = diffEnd; snappedTime = other.endTime; }
      });
      return snappedTime;
  };

  const handleGlobalMouseMove = useCallback((e: MouseEvent) => {
      if (isScrubbing) {
          updateTimeFromMouse(e.clientX);
          return;
      }
      if (!isDraggingSubtitle) return;
      const deltaPixels = e.clientX - isDraggingSubtitle.startX;
      const deltaTime = deltaPixels / zoom;
      const updated = [...transcriptions];
      const subs = updated[currentReviewIndex].subtitles;
      const subIndex = subs.findIndex(s => s.id === isDraggingSubtitle.id);
      if (subIndex === -1) return;
      const sub = subs[subIndex];

      if (isDraggingSubtitle.type === 'move') {
          let rawNewStart = isDraggingSubtitle.originalStart + deltaTime;
          let newStart = getSnapTime(rawNewStart, sub.id, subs);
          let newEnd = newStart + (isDraggingSubtitle.originalEnd - isDraggingSubtitle.originalStart);
          
          if (Math.abs(rawNewStart - newStart) > 0.001) {
             let rawNewEnd = isDraggingSubtitle.originalEnd + deltaTime;
             let snappedEnd = getSnapTime(rawNewEnd, sub.id, subs);
             if (Math.abs(rawNewEnd - snappedEnd) < Math.abs(rawNewStart - newStart)) {
                 newEnd = snappedEnd;
                 newStart = newEnd - (isDraggingSubtitle.originalEnd - isDraggingSubtitle.originalStart);
             }
          }

          if (newStart < 0) { newStart = 0; newEnd = isDraggingSubtitle.originalEnd - isDraggingSubtitle.originalStart; }
          sub.startTime = newStart; sub.endTime = newEnd;
      } else if (isDraggingSubtitle.type === 'resize-left') {
          let rawNewStart = isDraggingSubtitle.originalStart + deltaTime;
          let newStart = getSnapTime(rawNewStart, sub.id, subs);
          if (newStart > sub.endTime - 0.1) newStart = sub.endTime - 0.1;
          if (newStart < 0) newStart = 0;
          sub.startTime = newStart;
      } else if (isDraggingSubtitle.type === 'resize-right') {
          let rawNewEnd = isDraggingSubtitle.originalEnd + deltaTime;
          let newEnd = getSnapTime(rawNewEnd, sub.id, subs);
          if (newEnd < sub.startTime + 0.1) newEnd = sub.startTime + 0.1;
          sub.endTime = newEnd;
      }
      setTranscriptions(updated);
  }, [isDraggingSubtitle, isScrubbing, transcriptions, currentReviewIndex, zoom, updateTimeFromMouse, snapEnabled, duration]);

  const handleGlobalMouseUp = useCallback(() => { setIsDraggingSubtitle(null); setIsScrubbing(false); }, []);

  useEffect(() => {
      if (isDraggingSubtitle || isScrubbing) {
          window.addEventListener('mousemove', handleGlobalMouseMove);
          window.addEventListener('mouseup', handleGlobalMouseUp);
      }
      return () => {
          window.removeEventListener('mousemove', handleGlobalMouseMove);
          window.removeEventListener('mouseup', handleGlobalMouseUp);
      };
  }, [isDraggingSubtitle, isScrubbing, handleGlobalMouseMove, handleGlobalMouseUp]);

  const drawText = (ctx: CanvasRenderingContext2D, text: string, canvasWidth: number, canvasHeight: number, progress: number, currentStyle: SubtitleStyle) => {
       let opacity = 1; let scale = 1; let yOffset = 0;
       if (currentStyle.animation === 'fade') opacity = Math.min(1, progress / 0.3);
       else if (currentStyle.animation === 'pop') scale = Math.min(1, 0.5 + (progress / 0.3) * 0.5);
       else if (currentStyle.animation === 'slideUp') yOffset = Math.max(0, (1 - progress / 0.3) * 50);

       ctx.save();
       ctx.globalAlpha = opacity;
       ctx.translate(canvasWidth / 2, canvasHeight - currentStyle.bottomOffset - yOffset);
       ctx.scale(scale, scale);
       ctx.font = `bold ${currentStyle.fontSize}px ${currentStyle.fontFamily}`;
       ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
       ctx.shadowColor = currentStyle.shadowColor; ctx.shadowBlur = currentStyle.shadowBlur; ctx.shadowOffsetX = currentStyle.shadowOffsetX; ctx.shadowOffsetY = currentStyle.shadowOffsetY;

       const maxWidth = canvasWidth * 0.9;
       const words = text.split(''); const lines = []; let currentLine = words[0];
       for (let i = 1; i < words.length; i++) {
           if (ctx.measureText(currentLine + words[i]).width < maxWidth) currentLine += words[i];
           else { lines.push(currentLine); currentLine = words[i]; }
       }
       lines.push(currentLine);
       const lh = currentStyle.fontSize * 1.25;
       lines.reverse().forEach((line, index) => {
           const y = -(index * lh);
           if (currentStyle.strokeWidth > 0) { ctx.strokeStyle = currentStyle.strokeColor; ctx.lineWidth = currentStyle.strokeWidth; ctx.strokeText(line, 0, y); }
           ctx.fillStyle = currentStyle.textColor; ctx.fillText(line, 0, y);
       });
       ctx.restore();
  }

  const drawPreview = useCallback(() => {
    const video = previewVideoRef.current;
    const canvas = previewCanvasRef.current;
    if (!video || !canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (canvas.width !== video.videoWidth) canvas.width = video.videoWidth;
    if (canvas.height !== video.videoHeight) canvas.height = video.videoHeight;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const t = video.currentTime;
    const currentSubs = transcriptions[currentReviewIndex]?.subtitles || [];
    const activeSub = currentSubs.find(s => t >= s.startTime && t <= s.endTime);

    if (activeSub) {
       const progress = t - activeSub.startTime;
       const effectiveStyle = { ...globalStyle, ...(activeSub.style || {}) };
       drawText(ctx, activeSub.text, canvas.width, canvas.height, progress, effectiveStyle);
    }
    if (!video.paused && !video.ended) animationFrameRef.current = requestAnimationFrame(drawPreview);
  }, [globalStyle, transcriptions, currentReviewIndex]);

  useEffect(() => {
      const video = previewVideoRef.current; if (!video) return;
      const onTimeUpdate = () => { if (!isDraggingProgress && !isScrubbing) setCurrentTime(video.currentTime); if (video.paused) drawPreview(); };
      const onLoadedMetadata = () => { setDuration(video.duration); drawPreview(); };
      const onPlay = () => { setIsPreviewPlaying(true); drawPreview(); };
      const onPause = () => { setIsPreviewPlaying(false); if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current); drawPreview(); };
      const onSeeked = () => { setCurrentTime(video.currentTime); drawPreview(); };
      
      video.addEventListener('timeupdate', onTimeUpdate); 
      video.addEventListener('loadedmetadata', onLoadedMetadata); 
      video.addEventListener('play', onPlay); 
      video.addEventListener('pause', onPause); 
      video.addEventListener('seeked', onSeeked);

      if (!video.paused && !video.ended) { setIsPreviewPlaying(true); drawPreview(); }

      return () => { 
          video.removeEventListener('timeupdate', onTimeUpdate); 
          video.removeEventListener('loadedmetadata', onLoadedMetadata); 
          video.removeEventListener('play', onPlay); 
          video.removeEventListener('pause', onPause); 
          video.removeEventListener('seeked', onSeeked); 
          if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current); 
      };
  }, [drawPreview, isDraggingProgress, isScrubbing]);

  const handleSeek = (e: React.ChangeEvent<HTMLInputElement>) => { const t = parseFloat(e.target.value); setCurrentTime(t); if (previewVideoRef.current) previewVideoRef.current.currentTime = t; };

  const startProcessing = async () => {
    setPhase('processing');
    setStatus({ state: 'processing', progress: 0, message: '初始化...', currentFileIndex: 0, totalFiles: videoFiles.length });
    setResults([]);
    const tempResults: BatchResult[] = [];

    const processVideo = async (data: TranscriptionData): Promise<BatchResult> => {
        return new Promise((resolve, reject) => {
            const tempVideo = document.createElement('video');
            const tempCanvas = document.createElement('canvas');
            tempCanvas.width = resConfig.width; tempCanvas.height = resConfig.height;

            let audioContext: AudioContext | null = null;
            let stream: MediaStream | null = null;
            let recorder: MediaRecorder | null = null;
            let drawRequestId: number | null = null;

            const timeoutId = setTimeout(() => { cleanup(); reject(new Error("Timeout")); }, 180000);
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
                   const ctx = tempCanvas.getContext('2d');
                   if (!ctx) throw new Error("Canvas context failed");
                   
                   stream = tempCanvas.captureStream(30);
                   audioContext = new AudioContext();
                   const source = audioContext.createMediaElementSource(tempVideo);
                   const dest = audioContext.createMediaStreamDestination();
                   source.connect(dest);
                   if (dest.stream.getAudioTracks().length > 0) stream.addTrack(dest.stream.getAudioTracks()[0]);

                   const mimeTypes = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=h264', 'video/webm'];
                   const selectedMime = mimeTypes.find(type => MediaRecorder.isTypeSupported(type)) || 'video/webm';
                   const targetBitrate = Math.max((data.file.size * 8) / (data.file.duration || 1), 2500000);

                   recorder = new MediaRecorder(stream, { mimeType: selectedMime, videoBitsPerSecond: targetBitrate });
                   const chunks: Blob[] = [];
                   recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
                   recorder.onstop = () => {
                       const blob = new Blob(chunks, { type: selectedMime });
                       const url = URL.createObjectURL(blob);
                       cleanup();
                       resolve({ fileName: `sora-${data.file.name.split('.')[0]}.mp4`, blob, url });
                   };

                   const draw = () => {
                       if (tempVideo.paused || tempVideo.ended) { if (tempVideo.ended && recorder?.state === 'recording') recorder.stop(); return; }
                       ctx.drawImage(tempVideo, 0, 0, resConfig.width, resConfig.height);
                       const ct = tempVideo.currentTime;
                       const sub = data.subtitles.find(s => ct >= s.startTime && ct <= s.endTime);
                       if (sub) {
                           const effectiveStyle = { ...globalStyle, ...(sub.style || {}) };
                           drawText(ctx, sub.text, tempCanvas.width, tempCanvas.height, ct - sub.startTime, effectiveStyle);
                       }
                       drawRequestId = requestAnimationFrame(draw);
                   };
                   await tempVideo.play(); recorder.start(); draw();
               } catch (e) { cleanup(); reject(e); }
            };
            tempVideo.onerror = () => { cleanup(); reject(new Error("Video load failed")); };
            tempVideo.src = data.file.previewUrl;
        });
    };

    for (let i = 0; i < transcriptions.length; i++) {
        const item = transcriptions[i];
        setStatus(prev => ({ ...prev, currentFileIndex: i + 1, message: `正在处理 (${i+1}/${transcriptions.length}): ${item.file.name}` }));
        try {
            if (i > 0) await new Promise(r => setTimeout(r, 500));
            const result = await processVideo(item);
            tempResults.push(result);
            setResults([...tempResults]);
        } catch (e) { console.error(e); }
    }
    setPhase('completed'); setStatus(prev => ({ ...prev, state: 'completed', message: '全部完成！' }));
  };

  const downloadAll = async () => {
    if (results.length === 0) return;
    if (results.length === 1) { const a = document.createElement('a'); a.href = results[0].url; a.download = results[0].fileName; a.click(); return; }
    const zip = new JSZip(); results.forEach(res => { if(res.blob) zip.file(res.fileName, res.blob); });
    const content = await zip.generateAsync({ type: "blob" });
    const url = URL.createObjectURL(content);
    const a = document.createElement('a'); a.href = url; a.download = "sora_output.zip"; a.click();
  };

  const handleCopyTranscript = () => {
      const fullText = transcriptions[currentReviewIndex]?.subtitles.map(s => s.text).join('\n');
      if (fullText) {
          navigator.clipboard.writeText(fullText).then(() => {
              alert("文案已复制到剪贴板！");
          });
      }
  };

  const selectedSubtitle = transcriptions[currentReviewIndex]?.subtitles.find(s => s.id === selectedSubtitleId);
  
  // Style handling logic
  const editingStyle = selectedSubtitle?.style ? { ...globalStyle, ...selectedSubtitle.style } : globalStyle;
  const handleStyleChange = (field: keyof SubtitleStyle, value: any) => {
      if (selectedSubtitleId) {
          handleIndividualStyleChange({ [field]: value });
      } else {
          setGlobalStyle(prev => ({ ...prev, [field]: value }));
      }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-250px)] min-h-[700px]">
        <div className="flex items-center justify-between bg-surface border-b border-slate-700 px-6 py-4 rounded-t-xl shrink-0">
             <div className="flex items-center space-x-2 text-sm font-medium">
                 {['识别', '编辑', '分辨率', '导出'].map((step, idx) => {
                     const currentIdx = ['setup', 'review', 'config', 'completed'].indexOf(phase === 'analyzing' ? 'setup' : phase === 'processing' ? 'config' : phase);
                     const isActive = currentIdx >= idx;
                     return (
                        <div key={idx} className={`flex items-center ${isActive ? 'text-primary' : 'text-slate-500'}`}>
                            <span className="w-5 h-5 rounded-full border border-current flex items-center justify-center mr-1 text-xs">{idx + 1}</span>
                            {step}
                            {idx < 3 && <ChevronRight size={14} className="mx-2 text-slate-700"/>}
                        </div>
                     );
                 })}
             </div>
             <div className="flex items-center space-x-3">
                 {phase === 'setup' && <Button onClick={startAnalysis} isLoading={status.state === 'processing'} icon={<Sparkles size={16}/>}>开始处理</Button>}
                 {phase === 'review' && (
                     <>
                        <Button variant="secondary" onClick={startAnalysis} disabled={status.state === 'processing'} icon={<RefreshCw size={16}/>}>全部重新识别</Button>
                        <Button onClick={() => setPhase('config')} variant="primary">下一步</Button>
                     </>
                 )}
                 {phase === 'config' && <Button onClick={startProcessing} variant="primary" className="bg-purple-600 hover:bg-purple-700">开始合成</Button>}
                 {phase === 'completed' && <Button onClick={downloadAll} variant="primary" icon={<Download size={16}/>}>下载结果</Button>}
             </div>
        </div>

        <div className="flex-1 bg-background/50 border-x border-b border-slate-700 rounded-b-xl flex flex-col overflow-hidden relative">
            {showTranscriptModal && (
                <div className="absolute inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-8">
                    <div className="bg-surface border border-slate-700 rounded-xl w-full max-w-2xl flex flex-col h-3/4 shadow-2xl">
                        <div className="p-4 border-b border-slate-700 flex justify-between items-center bg-slate-800/50 rounded-t-xl">
                            <h3 className="font-medium text-white flex items-center"><FileText className="mr-2" size={18}/> 完整文案提取</h3>
                            <button onClick={() => setShowTranscriptModal(false)} className="text-slate-400 hover:text-white"><X size={20}/></button>
                        </div>
                        <div className="p-6 flex-1 overflow-y-auto custom-scrollbar bg-slate-900/50"><p className="whitespace-pre-wrap text-slate-300 text-sm leading-relaxed font-sans">{transcriptions[currentReviewIndex]?.subtitles.map(s => s.text).join('\n') || "暂无文案"}</p></div>
                        <div className="p-4 border-t border-slate-700 flex justify-end bg-slate-800/50 rounded-b-xl"><Button onClick={() => { handleCopyTranscript(); setShowTranscriptModal(false); }} icon={<Copy size={16}/>}>一键复制文案</Button></div>
                    </div>
                </div>
            )}

            {(phase === 'setup' || phase === 'analyzing' || phase === 'processing' || phase === 'completed') && (
                <div className="flex-1 flex items-center justify-center flex-col space-y-6 p-10">
                    {phase === 'setup' && (
                        <>
                            <div className="w-20 h-20 bg-slate-800 rounded-2xl flex items-center justify-center mb-2"><Monitor size={40} className="text-primary"/></div>
                            <h3 className="text-2xl font-medium text-white">Sora 素材批量处理</h3>
                            <p className="text-slate-400">全流程工具：AI 字幕识别 + 轨道编辑 + 批量分辨率调整。</p>
                        </>
                    )}
                    {(phase === 'analyzing' || phase === 'processing') && (
                        <>
                            <div className="w-24 h-24 border-4 border-slate-700 border-t-primary rounded-full animate-spin"></div>
                            <div className="text-center space-y-2"><h3 className="text-xl font-medium text-white">{status.message}</h3><p className="text-slate-400">进度: {status.currentFileIndex} / {status.totalFiles}</p></div>
                        </>
                    )}
                    {phase === 'completed' && (
                        <>
                            <div className="w-20 h-20 bg-green-500/10 text-green-500 rounded-full flex items-center justify-center mb-4"><CheckCircle size={40}/></div>
                            <h3 className="text-2xl font-medium text-white mb-4">全部完成！</h3>
                            <div className="max-w-lg w-full bg-surface border border-slate-700 rounded-lg p-4 max-h-60 overflow-y-auto custom-scrollbar">
                                {results.map((res, i) => <div key={i} className="flex justify-between text-sm py-2 border-b border-slate-800"><span className="text-slate-300 truncate w-3/4">{res.fileName}</span><a href={res.url} download={res.fileName} className="text-primary">下载</a></div>)}
                            </div>
                        </>
                    )}
                </div>
            )}

            {phase === 'config' && (
                <div className="flex-1 flex items-center justify-center p-10">
                    <div className="bg-surface border border-slate-700 p-8 rounded-xl max-w-md w-full space-y-6">
                        <h3 className="text-lg font-medium text-white flex items-center"><Monitor className="mr-2" size={20}/> 目标分辨率设置</h3>
                        <div className="grid grid-cols-2 gap-4">
                            <div><label className="text-xs text-slate-400 mb-1 block">宽度</label><input type="number" value={resConfig.width} onChange={e => setResConfig({...resConfig, width: parseInt(e.target.value)})} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white"/></div>
                            <div><label className="text-xs text-slate-400 mb-1 block">高度</label><input type="number" value={resConfig.height} onChange={e => setResConfig({...resConfig, height: parseInt(e.target.value)})} className="w-full bg-slate-900 border border-slate-700 rounded p-2 text-white"/></div>
                        </div>
                        <div className="flex gap-2 text-xs">
                            <button onClick={() => setResConfig({width: 1080, height: 1920})} className="flex-1 bg-slate-800 p-2 rounded hover:bg-slate-700 text-slate-300">9:16 (手机)</button>
                            <button onClick={() => setResConfig({width: 1920, height: 1080})} className="flex-1 bg-slate-800 p-2 rounded hover:bg-slate-700 text-slate-300">16:9 (横屏)</button>
                        </div>
                    </div>
                </div>
            )}

            {phase === 'review' && (
                <>
                    <div className="flex-1 flex min-h-0 border-b border-slate-800">
                        <div className="w-64 border-r border-slate-700 bg-surface/30 flex flex-col shrink-0">
                            <div className="p-3 border-b border-slate-700 font-medium text-slate-300 text-sm">视频素材</div>
                            <div className="overflow-y-auto flex-1 custom-scrollbar">
                                {transcriptions.map((item, idx) => (
                                    <button key={item.file.id} onClick={() => { setCurrentReviewIndex(idx); setSelectedSubtitleId(null); }} className={`w-full text-left px-4 py-3 border-b border-slate-800 text-sm transition-colors flex items-center justify-between group ${currentReviewIndex === idx ? 'bg-primary/10 text-primary border-l-2 border-l-primary' : 'text-slate-400 hover:bg-slate-800'}`}>
                                        <div className="flex items-center truncate pr-2 min-w-0">{item.error && <AlertCircle size={14} className="text-red-500 mr-2 shrink-0"/>}<span className="truncate">{item.file.name}</span></div>
                                        <div onClick={(e) => handleRetrySingle(e, idx)} className="p-1 rounded hover:bg-slate-600 text-slate-500 hover:text-white opacity-0 group-hover:opacity-100 transition-opacity" title="重新识别"><RefreshCw size={12}/></div>
                                    </button>
                                ))}
                            </div>
                        </div>

                        <div className="flex-1 bg-black relative flex flex-col">
                            <div className="flex-1 relative flex items-center justify-center overflow-hidden">
                                <canvas ref={previewCanvasRef} className="absolute inset-0 w-full h-full object-contain pointer-events-none z-10"/>
                                <video ref={previewVideoRef} src={transcriptions[currentReviewIndex]?.file.previewUrl} className="absolute inset-0 w-full h-full object-contain" muted={isMuted} playsInline controls={false} />
                                {!isPreviewPlaying && (<div className="absolute inset-0 z-20 flex items-center justify-center bg-black/20 pointer-events-none"><button onClick={() => previewVideoRef.current?.play()} className="p-4 bg-white/10 backdrop-blur-sm rounded-full text-white hover:bg-white/20 transition-all pointer-events-auto"><Play size={32} fill="currentColor" className="ml-1"/></button></div>)}
                            </div>
                            <div className="h-12 bg-surface/90 border-t border-slate-700 flex items-center px-4 space-x-4 shrink-0">
                                <button onClick={() => { if (previewVideoRef.current?.paused) previewVideoRef.current.play(); else previewVideoRef.current?.pause(); }} className="text-slate-200 hover:text-primary">{isPreviewPlaying ? <Pause size={20} fill="currentColor"/> : <Play size={20} fill="currentColor"/>}</button>
                                <span className="text-xs font-mono text-slate-400">{formatDisplayTime(currentTime)} / {formatDisplayTime(duration)}</span>
                                <div className="flex-1 mx-4 relative h-8 flex items-center">
                                     <input type="range" min="0" max={duration || 0} step="0.001" value={currentTime} onChange={handleSeek} onMouseDown={() => setIsDraggingProgress(true)} onMouseUp={() => setIsDraggingProgress(false)} className="w-full h-1 bg-slate-600 rounded-full appearance-none cursor-pointer accent-primary"/>
                                </div>
                                <button onClick={() => setIsMuted(!isMuted)} className="text-slate-200 hover:text-primary">{isMuted ? <VolumeX size={20}/> : <Volume2 size={20}/>}</button>
                            </div>
                        </div>

                        <div className="w-[550px] border-l border-slate-700 bg-surface/30 flex flex-col shrink-0 overflow-y-auto custom-scrollbar">
                            <div className="p-5 overflow-y-auto custom-scrollbar flex flex-col h-full">
                                <Button variant="secondary" className="w-full mb-6 bg-slate-800 border-slate-600 hover:bg-slate-700" onClick={() => setShowTranscriptModal(true)} icon={<FileText size={16}/>}>查看/复制完整文案</Button>
                                
                                <div className="space-y-4">
                                    {selectedSubtitle && (
                                        <div className="bg-slate-800/50 p-4 rounded-lg border border-slate-700 mb-6">
                                            <h4 className="text-sm font-semibold text-white mb-3">字幕内容编辑</h4>
                                            <textarea rows={2} value={selectedSubtitle.text} onChange={(e) => handleSubtitleChange(selectedSubtitle.id, { text: e.target.value })} className="w-full bg-slate-900 border border-slate-600 rounded p-2 text-white text-sm outline-none focus:border-primary mb-3 resize-none"/>
                                            <div className="flex justify-between">
                                                <div className="text-xs text-slate-400">
                                                    {formatDisplayTime(selectedSubtitle.startTime)} - {formatDisplayTime(selectedSubtitle.endTime)}
                                                </div>
                                                <button onClick={() => handleDeleteSubtitle(selectedSubtitle.id)} className="text-red-400 text-xs hover:underline flex items-center"><Trash2 size={12} className="mr-1"/> 删除</button>
                                            </div>
                                        </div>
                                    )}

                                    <div className="flex items-center justify-between mb-4">
                                        <h4 className="text-xs font-semibold text-slate-400 uppercase tracking-wider flex items-center">
                                            <Palette size={14} className="mr-2"/> 
                                            {selectedSubtitleId ? "单独样式设置" : "全局样式设置"}
                                        </h4>
                                        {selectedSubtitleId && (
                                            <div className="flex space-x-2">
                                                <button onClick={applyIndividualStyleToAll} className="text-xs bg-primary/20 text-primary px-2 py-1 rounded hover:bg-primary/30 flex items-center"><CopyCheck size={12} className="mr-1"/> 应用到所有</button>
                                                <button onClick={resetIndividualStyle} className="text-xs text-slate-400 hover:text-white hover:underline">重置</button>
                                            </div>
                                        )}
                                    </div>

                                    <div className="grid grid-cols-2 gap-x-4 gap-y-6">
                                        <div className="col-span-2">
                                            <label className="text-xs text-slate-400 block mb-1.5">字体选择</label>
                                            <select value={editingStyle.fontFamily} onChange={e => handleStyleChange('fontFamily', e.target.value)} className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-xs text-white outline-none">
                                                {FONT_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </select>
                                        </div>
                                        <div className="col-span-2">
                                            <label className="text-xs text-slate-400 block mb-1.5">入场动画</label>
                                            <select value={editingStyle.animation} onChange={e => handleStyleChange('animation', e.target.value as any)} className="w-full bg-slate-800 border border-slate-700 rounded px-2 py-1.5 text-xs text-white outline-none">
                                                {ANIMATION_OPTIONS.map(opt => <option key={opt.value} value={opt.value}>{opt.label}</option>)}
                                            </select>
                                        </div>
                                        <div><div className="flex justify-between text-xs text-slate-300 mb-1"><span>字号</span><span className="text-primary">{editingStyle.fontSize}px</span></div><input type="range" min="16" max="100" value={editingStyle.fontSize} onChange={e => handleStyleChange('fontSize', Number(e.target.value))} className="w-full accent-primary h-1 bg-slate-700 rounded-full appearance-none"/></div>
                                        <div><div className="flex justify-between text-xs text-slate-300 mb-1"><span>底部距离</span><span className="text-primary">{editingStyle.bottomOffset}px</span></div><input type="range" min="0" max="400" value={editingStyle.bottomOffset} onChange={e => handleStyleChange('bottomOffset', Number(e.target.value))} className="w-full accent-primary h-1 bg-slate-700 rounded-full appearance-none"/></div>
                                        <div><div className="flex justify-between text-xs text-slate-300 mb-1"><span>描边粗细</span><span className="text-primary">{editingStyle.strokeWidth}</span></div><input type="range" min="0" max="10" value={editingStyle.strokeWidth} onChange={e => handleStyleChange('strokeWidth', Number(e.target.value))} className="w-full accent-primary h-1 bg-slate-700 rounded-full appearance-none"/></div>
                                        <div><div className="flex justify-between text-xs text-slate-300 mb-1"><span>阴影模糊</span><span className="text-primary">{editingStyle.shadowBlur}</span></div><input type="range" min="0" max="20" value={editingStyle.shadowBlur} onChange={e => handleStyleChange('shadowBlur', Number(e.target.value))} className="w-full accent-primary h-1 bg-slate-700 rounded-full appearance-none"/></div>
                                        <div className="flex items-center justify-between p-2 bg-slate-800 rounded border border-slate-700"><span className="text-xs text-slate-400">文字色</span><input type="color" value={editingStyle.textColor} onChange={e => handleStyleChange('textColor', e.target.value)} className="w-5 h-5 rounded bg-transparent cursor-pointer border-none"/></div>
                                        <div className="flex items-center justify-between p-2 bg-slate-800 rounded border border-slate-700"><span className="text-xs text-slate-400">描边色</span><input type="color" value={editingStyle.strokeColor} onChange={e => handleStyleChange('strokeColor', e.target.value)} className="w-5 h-5 rounded bg-transparent cursor-pointer border-none"/></div>
                                        <div className="flex items-center justify-between p-2 bg-slate-800 rounded border border-slate-700"><span className="text-xs text-slate-400">阴影色</span><input type="color" value={editingStyle.shadowColor} onChange={e => handleStyleChange('shadowColor', e.target.value)} className="w-5 h-5 rounded bg-transparent cursor-pointer border-none"/></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="h-64 bg-surface/50 border-t border-slate-700 flex flex-col shrink-0 relative">
                        <div className="h-10 border-b border-slate-700 flex items-center px-4 justify-between bg-surface/80">
                            <div className="text-xs text-slate-400 font-mono flex items-center">
                                时间轴
                                <button onClick={() => setSnapEnabled(!snapEnabled)} className={`ml-4 flex items-center space-x-1 text-xs px-2 py-0.5 rounded ${snapEnabled ? 'bg-blue-500/20 text-blue-400' : 'text-slate-500 hover:text-slate-300'}`}>
                                    <Magnet size={12}/>
                                    <span>{snapEnabled ? '自动吸附开启' : '自动吸附关闭'}</span>
                                </button>
                            </div>
                            <div className="flex items-center space-x-2">
                                <button onClick={handleAddSubtitle} className="text-xs bg-slate-700 hover:bg-slate-600 text-white px-2 py-1 rounded flex items-center"><Plus size={12} className="mr-1"/> 添加</button>
                                <div className="h-4 w-px bg-slate-700 mx-2"></div>
                                <button onClick={() => setZoom(Math.max(10, zoom - 10))} className="text-slate-400 hover:text-white p-1"><ZoomOut size={14}/></button>
                                <input type="range" min="10" max="200" value={zoom} onChange={e => setZoom(Number(e.target.value))} className="w-24 h-1 bg-slate-600 rounded-full appearance-none accent-primary"/>
                                <button onClick={() => setZoom(Math.min(200, zoom + 10))} className="text-slate-400 hover:text-white p-1"><ZoomIn size={14}/></button>
                            </div>
                        </div>
                        <div className="flex-1 overflow-x-auto overflow-y-hidden relative custom-scrollbar select-none" ref={timelineRef}>
                            <div className="relative h-full" style={{ width: Math.max((duration || 60) * zoom + 200, 1000) }}>
                                <div className="h-6 border-b border-slate-700/50 bg-slate-800/30 sticky top-0 z-10 w-full cursor-pointer" onMouseDown={handleScrubStart}>
                                    {Array.from({ length: Math.ceil((duration || 60) / (zoom > 50 ? 1 : 5)) + 1 }).map((_, i) => {
                                        const time = i * (zoom > 50 ? 1 : 5);
                                        return (
                                            <div key={i} className="absolute top-0 h-full border-l border-slate-700 flex flex-col pointer-events-none" style={{ left: time * zoom }}>
                                                <span className="text-[9px] text-slate-500 ml-1">{time % 60 === 0 ? formatDisplayTime(time).split('.')[0] : ''}</span>
                                                <div className="flex-1 w-px bg-slate-800/50"></div>
                                            </div>
                                        )
                                    })}
                                </div>
                                <div className="absolute top-8 left-0 h-12 bg-slate-800/50 border-y border-slate-700/50 flex items-center justify-center overflow-hidden cursor-pointer hover:bg-slate-800/70 transition-colors" style={{ width: (duration || 0) * zoom }} onMouseDown={handleScrubStart}>
                                    <div className="flex space-x-20 opacity-20 pointer-events-none">{Array.from({length: Math.ceil((duration || 0)/5)}).map((_, i) => <div key={i} className="w-10 h-8 bg-slate-600 rounded"></div>)}</div>
                                    <span className="absolute text-xs text-slate-500 font-medium bg-slate-900/50 px-2 rounded pointer-events-none">视频预览轨道 (拖动预览)</span>
                                </div>
                                <div className="absolute top-24 left-0 h-16 w-full">
                                    {transcriptions[currentReviewIndex]?.subtitles.map(sub => (
                                        <div key={sub.id} onMouseDown={(e) => handleTimelineMouseDown(e, sub, 'move')} className={`absolute top-1 h-10 rounded-md border text-xs flex items-center justify-center overflow-hidden cursor-move select-none transition-colors ${selectedSubtitleId === sub.id ? 'bg-primary text-white border-white z-20 shadow-lg' : 'bg-purple-500/80 text-white border-purple-400/50 hover:bg-purple-500 z-10'}`} style={{ left: sub.startTime * zoom, width: Math.max((sub.endTime - sub.startTime) * zoom, 10) }}>
                                            <div className="truncate px-2 pointer-events-none">{sub.text}</div>
                                            <div onMouseDown={(e) => handleTimelineMouseDown(e, sub, 'resize-left')} className="absolute left-0 top-0 bottom-0 w-2 hover:bg-white/30 cursor-w-resize flex items-center justify-center group"><GripVertical size={8} className="opacity-0 group-hover:opacity-100"/></div>
                                            <div onMouseDown={(e) => handleTimelineMouseDown(e, sub, 'resize-right')} className="absolute right-0 top-0 bottom-0 w-2 hover:bg-white/30 cursor-e-resize flex items-center justify-center group"><GripVertical size={8} className="opacity-0 group-hover:opacity-100"/></div>
                                        </div>
                                    ))}
                                </div>
                                <div className="absolute top-0 bottom-0 w-0.5 bg-red-500 z-30 pointer-events-none" style={{ left: currentTime * zoom }}><div className="w-4 h-4 bg-red-500 -ml-2 rotate-45 transform shadow-sm"></div></div>
                            </div>
                        </div>
                    </div>
                </>
            )}
        </div>
    </div>
  );
};
