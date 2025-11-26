
import React, { useState } from 'react';
import { Button } from '../components/ui/Button';
import { searchViralVideos } from '../services/geminiService';
import { Search, Sparkles, Globe, AlertCircle, Link as LinkIcon } from 'lucide-react';

export const ViralSearchTool: React.FC = () => {
  const [query, setQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [report, setReport] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState('');

  const handleSearch = async () => {
    if (!query.trim()) return;
    setIsSearching(true);
    setReport(null);
    setStatusMessage('正在连接全网搜索数据库...');
    try {
      const result = await searchViralVideos(query, (msg) => setStatusMessage(msg));
      setReport(result);
    } catch (error: any) {
      setReport(`❌ 搜索失败: ${error.message || '请检查网络或 API Key'}`);
    } finally {
      setIsSearching(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !isSearching) handleSearch();
  };

  return (
    <div className="flex flex-col h-[calc(100vh-250px)] min-h-[600px]">
      <div className="bg-surface border-b border-slate-700 px-8 py-8 rounded-t-xl flex flex-col items-center justify-center shrink-0">
        <div className="w-16 h-16 bg-indigo-500/20 text-indigo-400 rounded-2xl flex items-center justify-center mb-4"><Globe size={32} /></div>
        <h2 className="text-2xl font-bold text-white mb-2">爆款视频搜寻</h2>
        <p className="text-slate-400 mb-6 text-center max-w-lg">输入您的产品名称，AI 将全网搜索抖音、快手等平台的最新爆款案例，并分析其火爆原因。</p>
        <div className="w-full max-w-2xl relative flex items-center">
            <div className="absolute left-4 text-slate-500"><Search size={20} /></div>
            <input type="text" value={query} onChange={(e) => setQuery(e.target.value)} onKeyDown={handleKeyDown} placeholder="例如：美白牙膏、车载手机支架、减脂餐..." className="w-full bg-slate-900 border border-slate-600 rounded-xl py-4 pl-12 pr-32 text-lg text-white focus:ring-2 focus:ring-indigo-500 focus:border-transparent outline-none shadow-xl"/>
            <div className="absolute right-2"><Button onClick={handleSearch} disabled={isSearching || !query.trim()} isLoading={isSearching} className="h-10 bg-indigo-600 hover:bg-indigo-700 text-base px-6">{isSearching ? '搜寻中' : '开始搜寻'}</Button></div>
        </div>
      </div>
      <div className="flex-1 bg-background/50 border-x border-b border-slate-700 rounded-b-xl overflow-hidden relative">
          {isSearching ? (
              <div className="flex flex-col items-center justify-center h-full space-y-4"><div className="w-16 h-16 border-4 border-slate-700 border-t-indigo-500 rounded-full animate-spin"></div><p className="text-indigo-300 animate-pulse">{statusMessage}</p></div>
          ) : report ? (
              <div className="h-full overflow-y-auto custom-scrollbar p-8 md:p-12">
                  <div className="max-w-4xl mx-auto bg-surface border border-slate-700 rounded-xl p-8 shadow-2xl">
                      <div className="prose prose-invert prose-lg max-w-none">
                          <div className="whitespace-pre-wrap text-slate-300 leading-relaxed font-sans">
                              {report.split('\n').map((line, i) => {
                                  const linkRegex = /\[(.*?)\]\((.*?)\)/g; const parts = []; let lastIndex = 0; let match;
                                  while ((match = linkRegex.exec(line)) !== null) {
                                      if (match.index > lastIndex) parts.push(line.substring(lastIndex, match.index));
                                      parts.push(<a key={match.index} href={match[2]} target="_blank" rel="noopener noreferrer" className="text-indigo-400 hover:underline inline-flex items-center"><LinkIcon size={14} className="mr-1"/>{match[1]}</a>);
                                      lastIndex = linkRegex.lastIndex;
                                  }
                                  if (lastIndex < line.length) parts.push(line.substring(lastIndex));
                                  if (line.startsWith('###')) return <h3 key={i} className="text-xl font-bold text-white mt-6 mb-3">{line.replace('###', '')}</h3>;
                                  if (line.startsWith('##')) return <h2 key={i} className="text-2xl font-bold text-indigo-400 mt-8 mb-4 border-b border-slate-700 pb-2">{line.replace('##', '')}</h2>;
                                  if (line.startsWith('-')) return <li key={i} className="ml-4 list-disc text-slate-300 mb-1">{parts.length ? parts : line.substring(1)}</li>;
                                  return <p key={i} className="mb-2">{parts.length ? parts : line}</p>;
                              })}
                          </div>
                      </div>
                  </div>
                  <div className="text-center mt-8 text-slate-500 text-sm"><p>数据来源：Google Search • 分析引擎：Gemini 2.5 Flash</p></div>
              </div>
          ) : (
              <div className="flex flex-col items-center justify-center h-full text-slate-600 space-y-4"><Sparkles size={64} className="opacity-20"/><p>搜索结果将显示在这里</p></div>
          )}
      </div>
    </div>
  );
};
