
import React, { useState, useRef } from 'react';
import { VideoFile, ProcessStatus } from '../types';
import { analyzeVideoContent } from '../services/geminiService';
import { Button } from '../components/ui/Button';
import { Sparkles, Play, FileText, AlertCircle, BrainCircuit } from 'lucide-react';

interface AnalysisToolProps {
  videoFiles: VideoFile[];
}

interface AnalysisResult {
  fileId: string;
  report: string;
}

export const AnalysisTool: React.FC<AnalysisToolProps> = ({ videoFiles }) => {
  const [status, setStatus] = useState<ProcessStatus>({
    state: 'idle',
    progress: 0,
    message: '',
    currentFileIndex: 0,
    totalFiles: videoFiles.length
  });

  const [results, setResults] = useState<AnalysisResult[]>([]);
  const [selectedFileId, setSelectedFileId] = useState<string>(videoFiles[0]?.id || '');
  
  const videoRef = useRef<HTMLVideoElement>(null);

  const startBatchAnalysis = async () => {
    setStatus({
      state: 'processing',
      progress: 0,
      message: '初始化分析引擎...',
      currentFileIndex: 0,
      totalFiles: videoFiles.length
    });
    setResults([]);

    const tempResults: AnalysisResult[] = [];

    for (let i = 0; i < videoFiles.length; i++) {
      const file = videoFiles[i];
      setStatus(prev => ({
        ...prev,
        currentFileIndex: i + 1,
        message: `正在分析 (${i + 1}/${videoFiles.length}): ${file.name}`,
      }));

      // Auto-select current file being analyzed
      setSelectedFileId(file.id);

      try {
        if (i > 0) await new Promise(r => setTimeout(r, 1000)); // Rate limit buffer
        
        const report = await analyzeVideoContent(file.file, (msg) => {
             setStatus(prev => ({ ...prev, message: `${file.name}: ${msg}` }));
        });

        tempResults.push({ fileId: file.id, report });
        setResults([...tempResults]);

      } catch (error: any) {
        console.error(`Error analyzing ${file.name}`, error);
        tempResults.push({ 
            fileId: file.id, 
            report: `❌ 分析失败: ${error.message || '未知错误'}` 
        });
        setResults([...tempResults]);
      }
    }

    setStatus(prev => ({
      ...prev,
      state: 'completed',
      message: '所有视频分析完成！',
      progress: 100
    }));
  };

  const selectedFile = videoFiles.find(f => f.id === selectedFileId);
  const selectedReport = results.find(r => r.fileId === selectedFileId)?.report;

  return (
    <div className="flex flex-col h-[calc(100vh-250px)] min-h-[600px]">
      {/* Toolbar */}
      <div className="bg-surface border-b border-slate-700 px-6 py-4 rounded-t-xl flex justify-between items-center">
        <div>
            <h3 className="text-lg font-medium text-white flex items-center">
                <BrainCircuit className="mr-2 text-orange-400" size={24}/>
                批量爆款视频分析
            </h3>
            <p className="text-xs text-slate-400 mt-1">AI 深度拆解视频的文案、节奏与爆款潜质</p>
        </div>
        <Button 
            onClick={startBatchAnalysis} 
            disabled={status.state === 'processing'}
            isLoading={status.state === 'processing'}
            className="bg-orange-600 hover:bg-orange-700"
            icon={<Sparkles size={16}/>}
        >
            {status.state === 'processing' ? 'AI 正在思考...' : '开始批量分析'}
        </Button>
      </div>

      <div className="flex-1 bg-surface/50 border-x border-b border-slate-700 rounded-b-xl flex overflow-hidden">
        {/* Left: File List */}
        <div className="w-64 border-r border-slate-700 bg-surface/30 flex flex-col">
            <div className="p-3 border-b border-slate-700 text-xs font-medium text-slate-400 uppercase tracking-wider">视频列表</div>
            <div className="flex-1 overflow-y-auto custom-scrollbar">
                {videoFiles.map((file, idx) => {
                    const hasResult = results.find(r => r.fileId === file.id);
                    return (
                        <button 
                            key={file.id} 
                            onClick={() => setSelectedFileId(file.id)}
                            className={`w-full text-left px-4 py-3 border-b border-slate-800 text-sm transition-colors flex items-center justify-between
                                ${selectedFileId === file.id ? 'bg-orange-500/10 text-orange-400 border-l-2 border-l-orange-500' : 'text-slate-400 hover:bg-slate-800'}
                            `}
                        >
                            <span className="truncate pr-2">{file.name}</span>
                            {hasResult && <FileText size={14} className="text-slate-500 shrink-0"/>}
                            {status.state === 'processing' && status.currentFileIndex === idx + 1 && <span className="w-2 h-2 bg-orange-500 rounded-full animate-pulse"></span>}
                        </button>
                    );
                })}
            </div>
        </div>

        {/* Middle: Report View */}
        <div className="flex-1 bg-slate-900/50 overflow-y-auto custom-scrollbar p-8 relative">
            {selectedReport ? (
                <div className="prose prose-invert prose-sm max-w-none">
                    <div className="whitespace-pre-wrap text-slate-300 leading-relaxed font-sans">
                        {selectedReport}
                    </div>
                </div>
            ) : (
                <div className="flex flex-col items-center justify-center h-full text-slate-500 space-y-4">
                    {status.state === 'processing' && selectedFileId === videoFiles[status.currentFileIndex! - 1]?.id ? (
                        <>
                            <div className="w-12 h-12 border-4 border-slate-700 border-t-orange-500 rounded-full animate-spin"></div>
                            <p className="animate-pulse">{status.message}</p>
                        </>
                    ) : (
                        <>
                            <FileText size={48} className="opacity-20"/>
                            <p>点击左侧视频查看分析报告</p>
                        </>
                    )}
                </div>
            )}
        </div>

        {/* Right: Video Player */}
        <div className="w-[400px] border-l border-slate-700 bg-black flex flex-col">
            <div className="p-3 border-b border-slate-700 bg-surface/30 text-xs text-slate-400 flex justify-between">
                <span>视频预览</span>
                {selectedFile && <span>{selectedFile.width}x{selectedFile.height}</span>}
            </div>
            <div className="flex-1 relative flex items-center justify-center bg-black/50">
                {selectedFile ? (
                    <video 
                        ref={videoRef}
                        src={selectedFile.previewUrl} 
                        controls 
                        className="max-w-full max-h-full object-contain"
                    />
                ) : (
                    <div className="text-slate-600 text-sm">无视频选中</div>
                )}
            </div>
            <div className="p-4 border-t border-slate-800 bg-surface/10">
                <div className="text-xs text-slate-500 leading-relaxed">
                    <AlertCircle size={14} className="inline mr-1 mb-0.5"/>
                    AI 分析基于视频的音频内容和抽样画面。分析结果仅供参考，建议结合实际运营数据进行优化。
                </div>
            </div>
        </div>
      </div>
    </div>
  );
};