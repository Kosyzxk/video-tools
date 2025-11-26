
import React, { useState, useRef, useEffect } from 'react';
import { Button } from '../components/ui/Button';
import { generateImage, editImage } from '../services/geminiService';
import { Sparkles, Image as ImageIcon, Brush, Eraser, Upload, Download, Undo, Redo, RefreshCw, Layers, X } from 'lucide-react';

export const ImageGenTool: React.FC = () => {
  const [mode, setMode] = useState<'create' | 'edit'>('create');
  const [prompt, setPrompt] = useState('');
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Batch Generation State
  const [batchCount, setBatchCount] = useState<1 | 2 | 4>(1);
  const [resultImages, setResultImages] = useState<string[]>([]);
  
  // Create Mode: Reference Image
  const [refImage, setRefImage] = useState<string | null>(null);

  // Edit Mode States
  const [uploadedImage, setUploadedImage] = useState<string | null>(null);
  const [brushSize, setBrushSize] = useState(20);
  const [isDrawing, setIsDrawing] = useState(false);
  const [tool, setTool] = useState<'brush' | 'eraser'>('brush');
  
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);

  // Handle Image Upload (Edit Mode Base or Create Mode Reference)
  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>, target: 'edit_base' | 'create_ref') => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = (event) => {
        const res = event.target?.result as string;
        if (target === 'edit_base') {
            setUploadedImage(res);
            setResultImages([]);
            setTimeout(initCanvas, 100);
        } else {
            setRefImage(res);
        }
      };
      reader.readAsDataURL(file);
    }
  };

  const initCanvas = () => {
    const canvas = canvasRef.current;
    const container = imageContainerRef.current;
    if (canvas && container && uploadedImage) {
        canvas.width = container.clientWidth;
        canvas.height = container.clientHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = 'rgba(0,0,0,0)';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
    }
  };

  // Drawing Logic
  const getMousePos = (e: React.MouseEvent) => {
      const canvas = canvasRef.current;
      if (!canvas) return { x: 0, y: 0 };
      const rect = canvas.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  };

  const startDrawing = (e: React.MouseEvent) => { setIsDrawing(true); draw(e); };
  const stopDrawing = () => { setIsDrawing(false); const ctx = canvasRef.current?.getContext('2d'); if (ctx) ctx.beginPath(); };

  const draw = (e: React.MouseEvent) => {
      if (!isDrawing || !uploadedImage) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (!canvas || !ctx) return;

      const { x, y } = getMousePos(e);
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (tool === 'brush') {
          ctx.globalCompositeOperation = 'source-over';
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.5)'; 
          ctx.lineTo(x, y); ctx.stroke(); ctx.beginPath(); ctx.moveTo(x, y);
      } else {
          ctx.globalCompositeOperation = 'destination-out';
          ctx.arc(x, y, brushSize / 2, 0, Math.PI * 2, false);
          ctx.fill(); ctx.beginPath(); ctx.moveTo(x, y);
      }
  };

  const clearMask = () => initCanvas();

  const handleGenerate = async () => {
      if (!prompt.trim()) return;
      setIsGenerating(true);
      setResultImages([]); // Clear previous results

      try {
          // Helper to run generation
          const runGen = async () => {
              if (mode === 'create') {
                  return await generateImage(prompt, refImage || undefined);
              } else {
                  if (!uploadedImage || !canvasRef.current) throw new Error("无底图");
                  const imgBase64 = uploadedImage.split(',')[1];
                  
                  const maskCanvas = document.createElement('canvas');
                  maskCanvas.width = canvasRef.current.width;
                  maskCanvas.height = canvasRef.current.height;
                  const mCtx = maskCanvas.getContext('2d');
                  if (mCtx) {
                      mCtx.fillStyle = 'black';
                      mCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
                      mCtx.drawImage(canvasRef.current, 0, 0);
                      mCtx.globalCompositeOperation = 'source-in';
                      mCtx.fillStyle = 'white';
                      mCtx.fillRect(0, 0, maskCanvas.width, maskCanvas.height);
                  }
                  const maskBase64 = maskCanvas.toDataURL('image/png').split(',')[1];
                  return await editImage(imgBase64, maskBase64, prompt);
              }
          };

          // Run in parallel for batch count
          // Note: Browser limit on concurrent requests might apply, but 4 is usually fine.
          const promises = Array.from({ length: batchCount }).map(() => runGen());
          
          // Handle individually to show progress or all at once? 
          // Let's wait for all for simplicity, or update as they come.
          // We'll start all, and as they finish, add to list.
          
          let completed = 0;
          const results: string[] = [];
          
          await Promise.all(promises.map(p => p.then(url => {
              results.push(url);
              setResultImages(prev => [...prev, url]);
              completed++;
          }).catch(e => console.error("Single gen failed", e))));

          if (results.length === 0) throw new Error("生成失败，请重试");

      } catch (error: any) {
          alert(`生成失败: ${error.message}`);
      } finally {
          setIsGenerating(false);
      }
  };

  return (
    <div className="flex flex-col h-[calc(100vh-250px)] min-h-[600px]">
        {/* Header */}
        <div className="bg-surface border-b border-slate-700 px-6 py-4 rounded-t-xl flex justify-between items-center shrink-0">
            <div className="flex items-center space-x-4">
                <div className="p-2 bg-teal-500/20 rounded-lg text-teal-400"><ImageIcon size={24}/></div>
                <h3 className="text-lg font-medium text-white">图文生成器</h3>
            </div>
            <div className="flex bg-slate-900 p-1 rounded-lg">
                <button onClick={() => { setMode('create'); setResultImages([]); }} className={`px-4 py-1.5 text-sm rounded-md transition-all ${mode === 'create' ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>文生图</button>
                <button onClick={() => { setMode('edit'); setResultImages([]); }} className={`px-4 py-1.5 text-sm rounded-md transition-all ${mode === 'edit' ? 'bg-slate-700 text-white shadow' : 'text-slate-400 hover:text-slate-200'}`}>图片重绘 (选区)</button>
            </div>
        </div>

        <div className="flex-1 bg-background/50 border-x border-b border-slate-700 rounded-b-xl flex overflow-hidden">
            {/* Left Controls */}
            <div className="w-80 border-r border-slate-700 bg-surface/30 p-6 flex flex-col shrink-0 overflow-y-auto custom-scrollbar">
                <div className="space-y-6">
                    {mode === 'create' && (
                        <div className="space-y-2">
                            <label className="text-sm font-medium text-slate-300 block">参考图片 (可选)</label>
                            {refImage ? (
                                <div className="relative group rounded-lg overflow-hidden border border-slate-700 h-32 w-full bg-black">
                                    <img src={refImage} className="w-full h-full object-contain opacity-80" alt="Ref"/>
                                    <button onClick={() => setRefImage(null)} className="absolute top-2 right-2 p-1 bg-black/50 hover:bg-red-500 rounded-full text-white transition-colors"><X size={14}/></button>
                                </div>
                            ) : (
                                <label className="border-2 border-dashed border-slate-700 rounded-lg h-24 flex flex-col items-center justify-center cursor-pointer hover:border-teal-500/50 hover:bg-slate-800/30 transition-all">
                                    <Upload size={20} className="text-slate-500 mb-1"/>
                                    <span className="text-xs text-slate-500">点击上传参考图</span>
                                    <input type="file" accept="image/*" className="hidden" onChange={(e) => handleImageUpload(e, 'create_ref')}/>
                                </label>
                            )}
                        </div>
                    )}

                    {mode === 'edit' && (
                        <div className="p-4 bg-slate-800/50 rounded-xl border border-slate-700">
                            <h4 className="text-sm font-medium text-slate-300 mb-3 flex items-center"><Brush size={16} className="mr-2"/> 画笔设置</h4>
                            <div className="flex space-x-2 mb-4">
                                <button onClick={() => setTool('brush')} className={`flex-1 py-2 rounded text-xs flex items-center justify-center ${tool === 'brush' ? 'bg-teal-600 text-white' : 'bg-slate-700 text-slate-400'}`}><Brush size={14} className="mr-1"/> 选区</button>
                                <button onClick={() => setTool('eraser')} className={`flex-1 py-2 rounded text-xs flex items-center justify-center ${tool === 'eraser' ? 'bg-teal-600 text-white' : 'bg-slate-700 text-slate-400'}`}><Eraser size={14} className="mr-1"/> 橡皮擦</button>
                            </div>
                            <div className="space-y-2">
                                <div className="flex justify-between text-xs text-slate-400"><span>大小: {brushSize}px</span></div>
                                <input type="range" min="5" max="100" value={brushSize} onChange={e => setBrushSize(Number(e.target.value))} className="w-full accent-teal-500 h-1 bg-slate-600 rounded-lg appearance-none"/>
                            </div>
                            <button onClick={clearMask} className="w-full mt-4 text-xs text-red-400 hover:bg-red-900/20 py-2 rounded border border-red-900/30">清空选区</button>
                        </div>
                    )}

                    <div>
                        <label className="text-sm font-medium text-slate-300 mb-2 block">提示词 (Prompt)</label>
                        <textarea 
                            value={prompt}
                            onChange={(e) => setPrompt(e.target.value)}
                            placeholder={mode === 'create' ? "描述你想生成的画面..." : "描述你想如何修改选区..."}
                            className="w-full h-32 bg-slate-900 border border-slate-700 rounded-xl p-3 text-sm text-white outline-none focus:ring-2 focus:ring-teal-500 resize-none"
                        />
                    </div>

                    {mode === 'create' && (
                        <div>
                            <label className="text-sm font-medium text-slate-300 mb-2 block">生成数量</label>
                            <div className="grid grid-cols-3 gap-2">
                                {[1, 2, 4].map(num => (
                                    <button 
                                        key={num} 
                                        onClick={() => setBatchCount(num as any)}
                                        className={`py-2 rounded text-sm border ${batchCount === num ? 'bg-teal-600 border-teal-500 text-white' : 'bg-slate-800 border-slate-700 text-slate-400 hover:border-slate-500'}`}
                                    >
                                        {num} 张
                                    </button>
                                ))}
                            </div>
                        </div>
                    )}

                    <Button 
                        onClick={handleGenerate} 
                        disabled={isGenerating || !prompt.trim() || (mode === 'edit' && !uploadedImage)}
                        isLoading={isGenerating}
                        className="w-full bg-teal-600 hover:bg-teal-700 h-12 text-lg shadow-lg shadow-teal-900/20"
                        icon={<Sparkles size={20}/>}
                    >
                        {isGenerating ? '正在生成...' : '立即生成'}
                    </Button>
                </div>
            </div>

            {/* Right: Workspace / Gallery */}
            <div className="flex-1 bg-black/50 relative p-8 overflow-y-auto custom-scrollbar">
                {resultImages.length > 0 ? (
                    // Result Gallery View
                    <div className="h-full flex flex-col">
                        <div className="flex justify-between items-center mb-6">
                            <h3 className="text-white font-medium flex items-center"><Sparkles className="mr-2 text-teal-400" size={18}/> 生成结果 ({resultImages.length})</h3>
                            <button onClick={() => setResultImages([])} className="text-xs text-slate-400 hover:text-white flex items-center"><Undo size={14} className="mr-1"/> 返回编辑</button>
                        </div>
                        <div className={`grid gap-6 ${resultImages.length === 1 ? 'grid-cols-1 h-full' : 'grid-cols-2'}`}>
                            {resultImages.map((img, idx) => (
                                <div key={idx} className="relative group rounded-xl overflow-hidden border border-slate-800 bg-black shadow-xl flex items-center justify-center">
                                    <img src={img} alt={`Result ${idx}`} className="max-w-full max-h-full object-contain"/>
                                    <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center space-x-4">
                                        <a href={img} download={`generated-${Date.now()}-${idx}.png`} className="p-3 bg-white text-black rounded-full hover:scale-110 transition-transform shadow-lg" title="下载">
                                            <Download size={24}/>
                                        </a>
                                    </div>
                                </div>
                            ))}
                        </div>
                    </div>
                ) : (
                    // Editor / Upload View
                    <div className="h-full flex flex-col items-center justify-center">
                        {mode === 'edit' && !uploadedImage ? (
                            <div className="text-center border-2 border-dashed border-slate-700 rounded-2xl p-16 hover:border-teal-500/50 hover:bg-slate-800/30 transition-all cursor-pointer relative group">
                                <div className="w-20 h-20 bg-slate-800 rounded-full flex items-center justify-center mx-auto mb-6 group-hover:scale-110 transition-transform">
                                    <Upload size={32} className="text-slate-400 group-hover:text-teal-400"/>
                                </div>
                                <p className="text-slate-200 text-xl font-medium mb-2">上传底图</p>
                                <p className="text-slate-500">拖拽或点击上传需要重绘的图片</p>
                                <input type="file" accept="image/*" onChange={(e) => handleImageUpload(e, 'edit_base')} className="absolute inset-0 opacity-0 cursor-pointer"/>
                            </div>
                        ) : mode === 'create' ? (
                            <div className="text-center text-slate-600">
                                <Sparkles size={80} className="mx-auto mb-6 opacity-10"/>
                                <p className="text-xl font-light">输入提示词，AI 将为您创造画面</p>
                            </div>
                        ) : (
                            /* Masking Canvas for Edit Mode */
                            <div className="relative max-w-full max-h-full shadow-2xl rounded-lg overflow-hidden" ref={imageContainerRef}>
                                <div className="relative" onMouseDown={startDrawing} onMouseMove={draw} onMouseUp={stopDrawing} onMouseLeave={stopDrawing}>
                                    <img src={uploadedImage!} alt="Upload" className="max-w-full max-h-[600px] object-contain select-none pointer-events-none"/>
                                    <canvas ref={canvasRef} className="absolute inset-0 w-full h-full cursor-crosshair touch-none"/>
                                </div>
                                <div className="absolute bottom-6 left-1/2 -translate-x-1/2 px-4 py-2 bg-black/60 backdrop-blur-md rounded-full text-xs text-slate-300 pointer-events-none border border-white/10">
                                    使用画笔涂抹需要修改的区域
                                </div>
                            </div>
                        )}
                    </div>
                )}
            </div>
        </div>
    </div>
  );
};