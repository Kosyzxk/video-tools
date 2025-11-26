
import React, { useState } from 'react';
import { VideoFile, ToolType } from './types';
import { VideoUploader } from './components/VideoUploader';
import { ResolutionTool } from './features/ResolutionTool';
import { SubtitleTool } from './features/SubtitleTool';
import { CropTool } from './features/CropTool';
import { TrimTool } from './features/TrimTool';
import { SoraTool } from './features/SoraTool';
import { AnalysisTool } from './features/AnalysisTool';
import { ViralSearchTool } from './features/ViralSearchTool';
import { ImageGenTool } from './features/ImageGenTool';
import { Maximize2, Type, Crop as CropIcon, Scissors, Monitor, BrainCircuit, Globe, Image as ImageIcon } from 'lucide-react';

const App: React.FC = () => {
  const [currentFiles, setCurrentFiles] = useState<VideoFile[]>([]);
  const [activeTool, setActiveTool] = useState<ToolType>(ToolType.RESOLUTION);

  const handleRemoveFile = (id: string) => {
      setCurrentFiles(prev => prev.filter(f => f.id !== id));
  };

  const handleAddFiles = (newFiles: VideoFile[]) => {
      setCurrentFiles(prev => [...prev, ...newFiles]);
  };

  // These tools don't require uploading a video first
  const isGlobalTool = [ToolType.SEARCH_VIRAL, ToolType.IMAGE_GEN].includes(activeTool);

  return (
    <div className="min-h-screen bg-background text-slate-200">
      <header className="border-b border-slate-800 bg-background/80 backdrop-blur-md sticky top-0 z-50">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center space-x-3">
            <img 
              src="https://upload-bbs.miyoushe.com/upload/2023/05/11/309374538/96c30e0ca8aafe4147e6f2377cf0e09b_7862980772606642088.jpg" 
              alt="Logo" 
              className="w-10 h-10 rounded-full object-cover border-2 border-primary/50 shadow-lg shadow-primary/20"
            />
            <h1 className="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-white to-slate-400">
              小康素材批量处理库
            </h1>
          </div>
          
          <nav className="flex space-x-1">
             <button onClick={() => setActiveTool(ToolType.SEARCH_VIRAL)} className={`text-sm px-3 py-2 rounded-md transition-colors ${activeTool === ToolType.SEARCH_VIRAL ? 'bg-indigo-500/20 text-indigo-400' : 'text-slate-400 hover:text-white'}`}>
                爆款搜寻
             </button>
             <button onClick={() => setActiveTool(ToolType.IMAGE_GEN)} className={`text-sm px-3 py-2 rounded-md transition-colors ${activeTool === ToolType.IMAGE_GEN ? 'bg-teal-500/20 text-teal-400' : 'text-slate-400 hover:text-white'}`}>
                图文生成
             </button>
             <a href="#" className="text-sm text-slate-400 hover:text-white px-3 py-2">支持</a>
          </nav>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {!isGlobalTool && (
            <section className="mb-8">
            <VideoUploader 
                files={currentFiles}
                onFilesSelected={handleAddFiles}
                onRemove={handleRemoveFile}
                onClearAll={() => { setCurrentFiles([]); setActiveTool(ToolType.RESOLUTION); }}
            />
            </section>
        )}

        {(currentFiles.length > 0 || isGlobalTool) ? (
          <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
            <div className="flex space-x-2 mb-8 border-b border-slate-800 overflow-x-auto pb-1 no-scrollbar">
              <button onClick={() => setActiveTool(ToolType.RESOLUTION)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.RESOLUTION ? 'border-primary text-primary' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <Maximize2 size={18} className="mr-2" /> 批量分辨率
              </button>
              <button onClick={() => setActiveTool(ToolType.SUBTITLE)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.SUBTITLE ? 'border-purple-500 text-purple-400' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <Type size={18} className="mr-2" /> 批量 AI 字幕
              </button>
              <button onClick={() => setActiveTool(ToolType.CROP)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.CROP ? 'border-green-500 text-green-400' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <CropIcon size={18} className="mr-2" /> 批量裁剪
              </button>
              <button onClick={() => setActiveTool(ToolType.TRIM)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.TRIM ? 'border-pink-500 text-pink-400' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <Scissors size={18} className="mr-2" /> 批量去头尾
              </button>
              <button onClick={() => setActiveTool(ToolType.SORA)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.SORA ? 'border-blue-400 text-blue-300' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <Monitor size={18} className="mr-2" /> Sora 素材处理
              </button>
              <button onClick={() => setActiveTool(ToolType.ANALYSIS)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.ANALYSIS ? 'border-orange-400 text-orange-300' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <BrainCircuit size={18} className="mr-2" /> 爆款分析
              </button>
              <button onClick={() => setActiveTool(ToolType.SEARCH_VIRAL)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.SEARCH_VIRAL ? 'border-indigo-400 text-indigo-300' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <Globe size={18} className="mr-2" /> 爆款搜寻
              </button>
              <button onClick={() => setActiveTool(ToolType.IMAGE_GEN)} className={`flex items-center px-4 py-3 border-b-2 font-medium text-sm transition-colors whitespace-nowrap ${activeTool === ToolType.IMAGE_GEN ? 'border-teal-400 text-teal-300' : 'border-transparent text-slate-400 hover:text-slate-200 hover:border-slate-700'}`}>
                <ImageIcon size={18} className="mr-2" /> 图文生成
              </button>
            </div>

            <div className="min-h-[500px]">
              {activeTool === ToolType.RESOLUTION && <ResolutionTool videoFiles={currentFiles} />}
              {activeTool === ToolType.SUBTITLE && <SubtitleTool videoFiles={currentFiles} />}
              {activeTool === ToolType.CROP && <CropTool videoFiles={currentFiles} />}
              {activeTool === ToolType.TRIM && <TrimTool videoFiles={currentFiles} />}
              {activeTool === ToolType.SORA && <SoraTool videoFiles={currentFiles} />}
              {activeTool === ToolType.ANALYSIS && <AnalysisTool videoFiles={currentFiles} />}
              {activeTool === ToolType.SEARCH_VIRAL && <ViralSearchTool />}
              {activeTool === ToolType.IMAGE_GEN && <ImageGenTool />}
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 mt-16 max-w-7xl mx-auto">
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-primary/20 text-primary rounded-lg flex items-center justify-center mb-4"><Maximize2 size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">批量调整大小</h3>
              <p className="text-slate-400 text-sm">拖入多个视频，在浏览器中高效转换视频分辨率并批量下载。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-purple-500/20 text-purple-400 rounded-lg flex items-center justify-center mb-4"><Type size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">批量 AI 字幕</h3>
              <p className="text-slate-400 text-sm">由 Gemini 2.5 Flash 驱动。一次性处理多个文件，自动识别并合成字幕。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-green-500/20 text-green-400 rounded-lg flex items-center justify-center mb-4"><CropIcon size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">批量裁剪</h3>
              <p className="text-slate-400 text-sm">统一移除黑边或更改多个素材的构图。支持 ZIP 打包下载。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-pink-500/20 text-pink-400 rounded-lg flex items-center justify-center mb-4"><Scissors size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">批量去头尾</h3>
              <p className="text-slate-400 text-sm">移除所有视频开头或结尾的指定时长。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-blue-500/20 text-blue-400 rounded-lg flex items-center justify-center mb-4"><Monitor size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">Sora 素材处理</h3>
              <p className="text-slate-400 text-sm">全流程工具：AI 字幕 + 批量分辨率调整，一站式出片。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors">
              <div className="w-12 h-12 bg-orange-500/20 text-orange-400 rounded-lg flex items-center justify-center mb-4"><BrainCircuit size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">爆款视频分析</h3>
              <p className="text-slate-400 text-sm">AI 深度拆解视频文案、钩子与节奏，助你打造爆款。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer" onClick={() => setActiveTool(ToolType.SEARCH_VIRAL)}>
              <div className="w-12 h-12 bg-indigo-500/20 text-indigo-400 rounded-lg flex items-center justify-center mb-4"><Globe size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">爆款视频搜寻</h3>
              <p className="text-slate-400 text-sm">输入产品名，AI 自动全网搜寻最新爆款视频案例与趋势。</p>
            </div>
            <div className="bg-surface/50 p-6 rounded-xl border border-slate-800 hover:border-slate-700 transition-colors cursor-pointer" onClick={() => setActiveTool(ToolType.IMAGE_GEN)}>
              <div className="w-12 h-12 bg-teal-500/20 text-teal-400 rounded-lg flex items-center justify-center mb-4"><ImageIcon size={24} /></div>
              <h3 className="text-lg font-semibold text-white mb-2">图文生成器</h3>
              <p className="text-slate-400 text-sm">AI 文生图 & 局部重绘。框选修改，创意无限。</p>
            </div>
          </div>
        )}
      </main>
    </div>
  );
};

export default App;
