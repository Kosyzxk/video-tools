import React, { useState, useRef, useEffect } from 'react';
import { VideoFile, CropConfig, ProcessStatus, BatchResult } from '../types';
import { Button } from '../components/ui/Button';
import { Crop, Play, CheckCircle, Download, Layers } from 'lucide-react';
import JSZip from 'jszip';

interface CropToolProps {
  videoFiles: VideoFile[];
}

export const CropTool: React.FC<CropToolProps> = ({ videoFiles }) => {
  const [crop, setCrop] = useState<CropConfig>({ x: 0, y: 0, width: 0, height: 0 });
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
      const w = videoFiles[0].width;
      const h = videoFiles[0].height;
      setCrop({
        x: Math.floor(w * 0.25),
        y: Math.floor(h * 0.25),
        width: Math.floor(w * 0.5),
        height: Math.floor(h * 0.5)
      });
    }
    setResults([]);
    setStatus(prev => ({ state: 'idle', message: '', progress: 0, currentFileIndex: 0, totalFiles: videoFiles.length }));
  }, [videoFiles]);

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
              reject(new Error("处理超时"));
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

              if (audioContext && audioContext.state !== 'closed') audioContext.close().catch(console.error);
          };

          tempVideo.autoplay = true;
          tempVideo.muted = false; 
          tempVideo.playsInline = true;
          tempVideo.crossOrigin = "anonymous";

          tempVideo.onloadeddata = async () => {
             try {
                 const safeWidth = Math.min(crop.width, (file.width || crop.width) - crop.x);
                 const safeHeight = Math.min(crop.height, (file.height || crop.height) - crop.y);

                 tempCanvas.width = safeWidth;
                 tempCanvas.height = safeHeight;
                 const ctx = tempCanvas.getContext('2d');
                 
                 stream = tempCanvas.captureStream(30);

                 audioContext = new AudioContext();
                 const source = audioContext.createMediaElementSource(tempVideo);
                 const dest = audioContext.createMediaStreamDestination();
                 source.connect(dest);

                 if (dest.stream.getAudioTracks().length > 0) stream.addTrack(dest.stream.getAudioTracks()[0]);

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

                 recorder = new MediaRecorder(stream, { mimeType: selectedMime, videoBitsPerSecond: targetBitrate });
                 const chunks: Blob[] = [];

                 recorder.ondataavailable = e => { if (e.data.size > 0) chunks.push(e.data); };
                 recorder.onstop = () => {
                    const blob = new Blob(chunks, { type: selectedMime });
                    const url = URL.createObjectURL(blob);
                    cleanup();
                    resolve({
                        fileName: `cropped-${file.name.split('.')[0]}.mp4`, // Force MP4
                        blob,
                        url
                    });
                 };

                 const uiCanvas = canvasRef.current;
                 const uiCtx = uiCanvas ? uiCanvas.getContext('2d') : null;
                 if (uiCanvas) {
                    uiCanvas.width = safeWidth;
                    uiCanvas.height = safeHeight;
                 }

                 const draw = () => {
                    if (tempVideo.paused || tempVideo.ended) {
                        if (tempVideo.ended && recorder?.state === 'recording') recorder.stop();
                        return;
                    }
                    if (ctx) ctx.drawImage(tempVideo, crop.x, crop.y, safeWidth, safeHeight, 0, 0, safeWidth, safeHeight);
                    if (uiCtx) uiCtx.drawImage(tempVideo, crop.x, crop.y, safeWidth, safeHeight, 0, 0, safeWidth, safeHeight);
                    drawRequestId = requestAnimationFrame(draw);
                 };

                 await tempVideo.play();
                 recorder.start();
                 draw();
             } catch(e) {
                 cleanup();
                 reject(e);
             }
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
        setStatus(prev => ({ ...prev, currentFileIndex: i + 1, message: `正在裁剪 (${i+1}/${videoFiles.length}): ${file.name}` }));
        try {
            if (i > 0) await new Promise(r => setTimeout(r, 500));
            const res = await processSingleVideo(file);
            tempResults.push(res);
            setResults([...tempResults]);
        } catch (e) {
            console.error(e);
        }
    }
    
    setStatus(prev => ({ ...prev, state: 'completed', message: '完成！' }));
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
      results.forEach(res => { if(res.blob) zip.file(res.fileName, res.blob); });
      const content = await zip.generateAsync({ type: "blob" });
      const url = URL.createObjectURL(content);
      const a = document.createElement('a');
      a.href = url;
      a.download = "batch_cropped_videos.zip";
      a.click();
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
       <div className="lg:col-span-1 space-y-6">
         <div className="bg-surface p-6 rounded-xl border border-slate-700">
           <h3 className="text-lg font-medium text-white mb-4">批量裁剪设置</h3>
           <p className="text-xs text-slate-400 mb-4">设置将应用到所有 <span className="text-white">{videoFiles.length}</span> 个视频。坐标以首个视频为基准。</p>
           
           <div className="space-y-4">
             <div>
                <label className="text-sm text-slate-400 flex justify-between">
                    <span>X 坐标</span> <span>{crop.x}px</span>
                </label>
                <input 
                    type="range" min="0" max={(videoFiles[0]?.width || 1000) - crop.width} 
                    value={crop.x}
                    onChange={(e) => setCrop({...crop, x: parseInt(e.target.value)})}
                    className="w-full accent-primary"
                />
             </div>
             <div>
                <label className="text-sm text-slate-400 flex justify-between">
                    <span>Y 坐标</span> <span>{crop.y}px</span>
                </label>
                <input 
                    type="range" min="0" max={(videoFiles[0]?.height || 1000) - crop.height} 
                    value={crop.y}
                    onChange={(e) => setCrop({...crop, y: parseInt(e.target.value)})}
                    className="w-full accent-primary"
                />
             </div>
             <div>
                <label className="text-sm text-slate-400 flex justify-between">
                    <span>宽度</span> <span>{crop.width}px</span>
                </label>
                <input 
                    type="range" min="100" max={(videoFiles[0]?.width || 1000) - crop.x} 
                    value={crop.width}
                    onChange={(e) => setCrop({...crop, width: parseInt(e.target.value)})}
                    className="w-full accent-primary"
                />
             </div>
             <div>
                <label className="text-sm text-slate-400 flex justify-between">
                    <span>高度</span> <span>{crop.height}px</span>
                </label>
                <input 
                    type="range" min="100" max={(videoFiles[0]?.height || 1000) - crop.y} 
                    value={crop.height}
                    onChange={(e) => setCrop({...crop, height: parseInt(e.target.value)})}
                    className="w-full accent-primary"
                />
             </div>
           </div>

           <div className="mt-6 pt-6 border-t border-slate-700">
               <p className="text-sm text-slate-400 mb-2">裁剪后尺寸</p>
               <p className="text-xl font-bold text-primary">{crop.width} x {crop.height}</p>
           </div>
           
           <Button 
             onClick={startBatchProcessing}
             disabled={status.state === 'processing'}
             isLoading={status.state === 'processing'}
             className="w-full mt-6"
             icon={<Layers size={18} />}
           >
             {status.state === 'processing' ? '处理中...' : '开始批量裁剪'}
           </Button>
         </div>

         {results.length > 0 && (
          <div className="bg-surface rounded-xl border border-slate-700 p-4">
             <div className="flex justify-between items-center mb-2">
                 <span className="text-slate-200 font-medium">结果列表</span>
                 <Button onClick={downloadAll} variant="primary" className="text-xs px-2 py-1 h-8">
                    <Download size={14} className="mr-1"/> 
                    {results.length > 1 ? "打包下载" : "下载"}
                 </Button>
             </div>
             <div className="space-y-1 max-h-[150px] overflow-y-auto custom-scrollbar">
                 {results.map((r, i) => (
                     <div key={i} className="text-xs text-slate-400 flex justify-between p-1 hover:bg-slate-800 rounded">
                         <span className="truncate w-3/4">{r.fileName}</span>
                         <CheckCircle size={12} className="text-green-500"/>
                     </div>
                 ))}
             </div>
          </div>
         )}
       </div>

       <div className="lg:col-span-2">
          <div className="bg-black/50 border border-slate-800 rounded-xl overflow-hidden relative flex items-center justify-center p-4">
             <canvas 
                ref={canvasRef} 
                className={status.state === 'processing' ? 'block max-w-full max-h-[600px]' : 'hidden'}
             />
             
             <div className={`relative inline-block max-w-full ${status.state === 'processing' ? 'hidden' : 'block'}`}>
                <video 
                    ref={videoRef}
                    className="max-w-full max-h-[600px] block"
                    src={videoFiles[0]?.previewUrl}
                    controls
                    // muted removed here
                />
                
                {status.state === 'idle' && videoFiles.length > 0 && (
                    <div 
                        className="absolute border-2 border-primary bg-primary/20 pointer-events-none"
                        style={{
                            left: `${(crop.x / (videoFiles[0].width || 1)) * 100}%`,
                            top: `${(crop.y / (videoFiles[0].height || 1)) * 100}%`,
                            width: `${(crop.width / (videoFiles[0].width || 1)) * 100}%`,
                            height: `${(crop.height / (videoFiles[0].height || 1)) * 100}%`,
                        }}
                    >
                        <span className="absolute top-0 left-0 bg-primary text-white text-[10px] px-1">裁剪预览</span>
                    </div>
                )}
             </div>
             
             {status.state === 'processing' && (
                <div className="absolute top-4 left-4 bg-black/70 backdrop-blur px-3 py-1 rounded-full text-xs text-white border border-white/10 pointer-events-none">
                    处理中: {videoFiles[status.currentFileIndex! - 1]?.name}
                </div>
            )}
          </div>
       </div>
    </div>
  );
};