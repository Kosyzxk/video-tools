import React, { useCallback, useState } from 'react';
import { Upload, FileVideo, X, Plus } from 'lucide-react';
import { VideoFile } from '../types';

interface VideoUploaderProps {
  onFilesSelected: (files: VideoFile[]) => void;
  files: VideoFile[];
  onRemove: (id: string) => void;
  onClearAll: () => void;
}

export const VideoUploader: React.FC<VideoUploaderProps> = ({ onFilesSelected, files, onRemove, onClearAll }) => {
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const processFiles = (fileList: FileList | File[]) => {
    const newFiles: VideoFile[] = [];
    let processedCount = 0;
    const total = fileList.length;

    Array.from(fileList).forEach(file => {
      if (!file.type.startsWith('video/')) return;

      const videoId = Math.random().toString(36).substring(7);
      const url = URL.createObjectURL(file);

      const video = document.createElement('video');
      video.preload = 'metadata';
      video.onloadedmetadata = () => {
        newFiles.push({
          id: videoId,
          file,
          previewUrl: url,
          name: file.name,
          size: file.size,
          width: video.videoWidth,
          height: video.videoHeight,
          duration: video.duration
        });
        
        processedCount++;
        if (processedCount === total || (fileList instanceof FileList && processedCount === fileList.length)) {
           // Basic batch update
           onFilesSelected(newFiles);
        }
      };
      // Handle error if video is corrupt
      video.onerror = () => {
          processedCount++;
          if (processedCount === total) onFilesSelected(newFiles);
      };
      video.src = url;
    });
  };

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      processFiles(e.dataTransfer.files);
    }
  }, [onFilesSelected]);

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      processFiles(e.target.files);
    }
  };

  if (files.length > 0) {
    return (
      <div className="w-full space-y-4">
        <div className="flex items-center justify-between mb-2">
            <h3 className="text-slate-300 font-medium">已选择 {files.length} 个文件</h3>
            <div className="flex space-x-2">
                 <label className="cursor-pointer text-sm bg-slate-800 hover:bg-slate-700 text-white px-3 py-1.5 rounded-lg flex items-center transition-colors">
                    <Plus size={16} className="mr-1"/> 添加更多
                    <input 
                      type="file" 
                      accept="video/*" 
                      multiple
                      className="hidden" 
                      onChange={handleInputChange}
                    />
                 </label>
                <button onClick={onClearAll} className="text-sm text-red-400 hover:text-red-300 px-2">
                    清空全部
                </button>
            </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 max-h-[220px] overflow-y-auto pr-2 custom-scrollbar">
            {files.map(file => (
                <div key={file.id} className="bg-surface rounded-lg border border-slate-700 p-3 flex items-center justify-between animate-in fade-in slide-in-from-bottom-1">
                    <div className="flex items-center space-x-3 overflow-hidden">
                        <div className="bg-primary/10 p-2 rounded-lg text-primary shrink-0">
                            <FileVideo size={20} />
                        </div>
                        <div className="min-w-0">
                            <p className="font-medium text-slate-200 truncate text-sm">{file.name}</p>
                            <p className="text-xs text-slate-500">
                            {file.width}x{file.height} • {(file.size / (1024 * 1024)).toFixed(1)} MB
                            </p>
                        </div>
                    </div>
                    <button 
                    onClick={() => onRemove(file.id)}
                    className="p-1.5 hover:bg-slate-700 rounded-full text-slate-400 hover:text-red-400 transition-colors shrink-0"
                    >
                    <X size={16} />
                    </button>
                </div>
            ))}
        </div>
      </div>
    );
  }

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className={`
        w-full h-64 border-2 border-dashed rounded-xl flex flex-col items-center justify-center cursor-pointer transition-all duration-200
        ${isDragging 
          ? 'border-primary bg-primary/5 scale-[1.01]' 
          : 'border-slate-700 hover:border-slate-500 hover:bg-slate-800/50 bg-surface'
        }
      `}
    >
      <label className="flex flex-col items-center cursor-pointer w-full h-full justify-center">
        <div className={`p-4 rounded-full mb-4 transition-colors ${isDragging ? 'bg-primary/20 text-primary' : 'bg-slate-800 text-slate-400'}`}>
          <Upload size={32} />
        </div>
        <p className="text-lg font-medium text-slate-200">拖拽视频到此处</p>
        <p className="text-sm text-slate-500 mt-2">支持批量上传 • 点击浏览文件</p>
        <input 
          type="file" 
          accept="video/*" 
          multiple
          className="hidden" 
          onChange={handleInputChange}
        />
      </label>
    </div>
  );
};