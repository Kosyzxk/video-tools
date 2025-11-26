import React, { useState, useRef, useEffect } from 'react';
import { VideoFile, ProcessStatus, ResolutionConfig, BatchResult } from '../types';
import { Button } from '../components/ui/Button';
import { Download, Play, CheckCircle, Layers } from 'lucide-react';
import JSZip from 'jszip';

interface ResolutionToolProps {
  videoFiles: VideoFile[];
}

export const ResolutionTool: React.FC<ResolutionToolProps> = ({ videoFiles }) => {
  const [config, setConfig] = useState<ResolutionConfig>({
    width: 1280,
    height: 720,
    maintainAspectRatio: true,
  });
  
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

  useEffect(() => {
    if (videoFiles.length > 0 && videoFiles[0].width && videoFiles[0].height) {
      setConfig(prev => ({
        ...prev,
        width: videoFiles[0].width!,
        height: videoFiles[0].height!,
      }));
    }
    setResults([]);
    setStatus(prev => ({ ...prev, totalFiles: videoFiles.length, currentFileIndex: 0, state: 'idle', message: '' }));
  }, [videoFiles]);

  const handleDimensionChange = (key: 'width' | 'height', value: number) => {
    if (config.maintainAspectRatio && videoFiles[0]?.width && videoFiles[0]?.height) {
      const ratio = videoFiles[0].width / videoFiles[0].height;
      if (key === 'width') {
        setConfig({ ...config, width: value, height: Math.round(value / ratio) });
      } else {
        setConfig({ ...config, height: value, width: Math.round(value * ratio) });
      }
    } else {
      setConfig({ ...config, [key]: value });
    }
  };

  const processSingleVideo = async (file: VideoFile): Promise<BatchResult> => {
      return new Promise((resolve, reject) => {
          const tempVideo = document.createElement('video');
          const tempCanvas = document.createElement('canvas');
          let audioContext: AudioContext | null = null;
          let stream: MediaStream | null = null;
          let recorder: MediaRecorder | null = null;
          let drawRequestId: number | null = null;
          
          const timeoutId = setTimeout(() => {
              cleanup();
              reject(new Error("处理超时 (15s)"));
          }, 150000); 

          const cleanup = () => {
              clearTimeout(timeoutId);
              if (drawRequestId) cancelAnimationFrame(drawRequestId);
              if (stream) stream.getTracks().forEach(t => t.stop());
              if (recorder && recorder.state !== 'inactive') recorder.stop();
              
              tempVideo.pause();
              tempVideo.removeAttribute('src');
              tempVideo.load();
              tempVideo.remove();
              tempCanvas.remove();
              
              if (audioContext) {
                  if (audioContext.state !== 'closed') audioContext.close().catch(console.error);
              }
          };

          tempVideo.autoplay = true;
          tempVideo.muted = false; 
          tempVideo.playsInline = true;
          tempVideo.crossOrigin = "anonymous";

          tempVideo.onloadeddata = async () => {
             try {
                tempCanvas.width = config.width;
                tempCanvas.height = config.height;
                const ctx = tempCanvas.getContext('2d');
                
                stream = tempCanvas.captureStream(30);

                audioContext = new AudioContext();
                const source = audioContext.createMediaElementSource(tempVideo);
                const dest = audioContext.createMediaStreamDestination();
                source.connect(dest);
                
                if (dest.stream.getAudioTracks().length > 0) {
                    stream.addTrack(dest.stream.getAudioTracks()[0]);
                }

                // Priority for MP4/H264
                const mimeTypes = [
                    'video/mp4;codecs=avc1',
                    'video/mp4',
                    'video/webm;codecs=h264',
                    'video/webm;codecs=vp9',
                    'video/webm'
                ];
                const selectedMime = mimeTypes.find(type => MediaRecorder.isTypeSupported(type)) || 'video/webm';

                const originalBitrate = (file.size * 8) / (file.duration || 1);
                const targetBitrate = Math.max(originalBitrate, 2500000);

                recorder = new MediaRecorder(stream, { 
                    mimeType: selectedMime, 
                    videoBitsPerSecond: targetBitrate 
                });
                
                const chunks: Blob[] = [];
                recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
                
                recorder.onstop = async () => {
                    const blob = new Blob(chunks, { type: selectedMime });
                    const url = URL.createObjectURL(blob);
                    cleanup();
                    resolve({
                        fileName: `resized-${file.name.split('.')[0]}.mp4`, // Force MP4 extension
                        blob: blob,
                        url: url
                    });
                };

                const uiCanvas = canvasRef.current;
                const uiCtx = uiCanvas ? uiCanvas.getContext('2d') : null;
                if (uiCanvas) {
                    uiCanvas.width = config.width;
                    uiCanvas.height = config.height;
                }

                const draw = () => {
                    if (tempVideo.paused || tempVideo.ended) {
                        if (tempVideo.ended && recorder?.state === 'recording') {
                             recorder.stop();
                        }
                        return;
                    }
                    
                    if (ctx) ctx.drawImage(tempVideo, 0, 0, config.width, config.height);
                    if (uiCtx) uiCtx.drawImage(tempVideo, 0, 0, config.width, config.height);
                    
                    drawRequestId = requestAnimationFrame(draw);
                };

                await tempVideo.play();
                recorder.start();
                draw();

             } catch (err) {
                 cleanup();
                 reject(err);
             }
          };

          tempVideo.onerror = (e) => {
              cleanup();
              reject(new Error(`视频加载失败: ${tempVideo.error?.message}`));
          };

          tempVideo.src = file.previewUrl;
      });
  };

  const startBatchProcessing = async () => {
    setStatus({
        state: 'processing',
        progress: 0,
        message: '开始批量处理...',
        currentFileIndex: 0,
        totalFiles: videoFiles.length
    });
    setResults([]);

    const tempResults: BatchResult[] = [];

    for (let i = 0; i < videoFiles.length; i++) {
        const file = videoFiles[i];
        setStatus(prev => ({
            ...prev,
            currentFileIndex: i + 1,
            message: `正在处理 (${i + 1}/${videoFiles.length}): ${file.name}`,
            progress: 0
        }));

        try {
            if (i > 0) await new Promise(r => setTimeout(r, 500));
            
            const result = await processSingleVideo(file);
            tempResults.push(result);
            setResults([...tempResults]); 
        } catch (error: any) {
            console.error(`Error processing ${file.name}`, error);
        }
    }

    setStatus(prev => ({
        ...prev,
        state: 'completed',
        message: '批量处理完成！',
        progress: 100
    }));
  };

  const downloadAll = async () => {
      if (results.length === 0) return;
      
      if (results.length === 1) {
          const a = document.createElement('a');
          a.href = results[0].url;
          a.download = results[0].fileName;
          a.click();
          return;
      }

      const zip = new JSZip();
      results.forEach(res => {
          if (res.blob) zip.file(res.fileName, res.blob);
      });

      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = "batch_resized_videos.zip";
      a.click();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
      <div className="space-y-6">
        <div className="bg-surface p-6 rounded-xl border border-slate-700">
          <div className="flex justify-between items-center mb-4">
             <h3 className="text-lg font-medium text-white">批量输出设置</h3>
             <span className="text-xs px-2 py-1 bg-primary/20 text-primary rounded-full">
                共 {videoFiles.length} 个文件
             </span>
          </div>
          
          <div className="grid grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-sm text-slate-400 mb-1">统一宽度 (px)</label>
              <input
                type="number"
                value={config.width}
                onChange={(e) => handleDimensionChange('width', parseInt(e.target.value) || 0)}
                className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
            <div>
              <label className="block text-sm text-slate-400 mb-1">统一高度 (px)</label>
              <input
                type="number"
                value={config.height}
                onChange={(e) => handleDimensionChange('height', parseInt(e.target.value) || 0)}
                className="w-full bg-slate-800 border border-slate-600 rounded-lg px-3 py-2 text-white focus:ring-2 focus:ring-primary outline-none"
              />
            </div>
          </div>

          <div className="flex items-center mb-6">
            <input
              type="checkbox"
              id="aspect"
              checked={config.maintainAspectRatio}
              onChange={(e) => setConfig({ ...config, maintainAspectRatio: e.target.checked })}
              className="w-4 h-4 rounded border-slate-600 bg-slate-800 text-primary focus:ring-primary"
            />
            <label htmlFor="aspect" className="ml-2 text-sm text-slate-300">保持纵横比（基于首个视频）</label>
          </div>

          <Button 
            onClick={startBatchProcessing} 
            disabled={status.state === 'processing'}
            isLoading={status.state === 'processing'}
            className="w-full"
            icon={<Layers size={18} />}
          >
            {status.state === 'processing' 
                ? `正在处理 ${status.currentFileIndex}/${status.totalFiles}...` 
                : '开始批量处理'}
          </Button>
        </div>

        {results.length > 0 && (
          <div className="bg-surface rounded-xl border border-slate-700 overflow-hidden">
             <div className="p-4 border-b border-slate-700 flex justify-between items-center bg-slate-800/50">
                 <h4 className="font-medium text-slate-200">处理结果 ({results.length})</h4>
                 <Button 
                    variant="primary" 
                    onClick={downloadAll}
                    disabled={status.state === 'processing'}
                    className="text-xs px-3 py-1 h-8"
                 >
                    <Download size={14} className="mr-1"/> 
                    {results.length > 1 ? "打包下载 (ZIP)" : "下载视频"}
                 </Button>
             </div>
             <div className="max-h-[200px] overflow-y-auto p-2 space-y-2 custom-scrollbar">
                 {results.map((res, idx) => (
                     <div key={idx} className="flex items-center justify-between p-2 bg-slate-800 rounded">
                         <span className="text-sm text-slate-300 truncate max-w-[200px]">{res.fileName}</span>
                         <CheckCircle size={16} className="text-green-500"/>
                     </div>
                 ))}
             </div>
          </div>
        )}
      </div>

      <div className="bg-black/40 rounded-xl overflow-hidden border border-slate-800 flex items-center justify-center relative h-[600px] w-[338px] mx-auto">
        <canvas 
            ref={canvasRef} 
            className={`w-full h-full object-contain ${status.state === 'processing' ? 'opacity-100' : 'opacity-0'}`} 
        />
        
        <video 
          ref={videoRef}
          className={`w-full h-full object-contain absolute ${status.state === 'idle' ? 'opacity-100' : 'opacity-0 pointer-events-none'}`}
          src={videoFiles[0]?.previewUrl}
          controls
          playsInline
        />
        
        {status.state === 'idle' && results.length === 0 && (
           <div className="absolute inset-0 flex flex-col items-center justify-center text-slate-500 pointer-events-none">
               <p className="mt-12 text-sm">点击“开始批量处理”预览效果</p>
           </div>
        )}

        {status.state === 'processing' && (
            <div className="absolute top-4 left-4 right-4 text-center bg-black/70 backdrop-blur px-3 py-1 rounded-full text-xs text-white border border-white/10">
                处理中: {videoFiles[status.currentFileIndex! - 1]?.name}
            </div>
        )}
      </div>
    </div>
  );
};