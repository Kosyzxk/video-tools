
import { GoogleGenAI } from "@google/genai";

// Initialize Gemini client
const ai = new GoogleGenAI({ apiKey: process.env.API_KEY });

/**
 * Converts a File object to a Base64 string for Gemini inline data.
 */
const fileToGenerativePart = async (file: File): Promise<{ inlineData: { data: string; mimeType: string } }> => {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const base64String = (reader.result as string).split(',')[1];
      resolve({
        inlineData: {
          data: base64String,
          mimeType: file.type,
        },
      });
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
};

/**
 * Generates Chinese subtitles for a video file.
 */
export const generateSubtitles = async (videoFile: File, onProgress: (msg: string) => void): Promise<string> => {
  if (!process.env.API_KEY) {
    throw new Error("缺少 API 密钥。请设置 API_KEY 环境变量。");
  }

  try {
    onProgress("正在准备视频上传...");
    
    // Check file size limit (approx check for browser environment safety)
    if (videoFile.size > 20 * 1024 * 1024) {
       onProgress("警告：文件较大。上传可能需要较长时间。");
    }

    const videoPart = await fileToGenerativePart(videoFile);

    onProgress("正在使用 Gemini AI 分析音频（这可能需要一点时间）...");

    const prompt = `
      请仔细聆听此视频文件中的音频。
      识别所有中文（普通话/粤语）对话。
      生成标准的 SRT (SubRip Subtitle) 格式字符串。
      
      重要要求：
      1. **拆分长句**：每一行字幕不要过长。如果一句话超过 15 个中文字符，请务必根据语意将其拆分为两条或多条时间轴连续的字幕。
      2. **避免双行**：尽量保持每条字幕只有一行文本。
      3. 严格遵循 SRT 格式（序号，时间轴 -> 时间轴，文本）。
      4. 时间轴必须准确。
      5. 仅输出 SRT 内容。不要包含 markdown 代码块（如 \`\`\`srt）或任何对话性文本。
      6. 如果没有检测到语音，请返回 "NO_SPEECH_DETECTED"。
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: {
        parts: [videoPart, { text: prompt }]
      },
      config: {
        temperature: 0.1, 
      }
    });

    const text = response.text;
    if (!text) throw new Error("未生成响应。");

    return text.trim();

  } catch (error: any) {
    console.error("Gemini Error:", error);
    throw new Error(error.message || "生成字幕失败。");
  }
};

/**
 * Analyzes a video for viral potential (hooks, editing, content).
 */
export const analyzeVideoContent = async (videoFile: File, onProgress: (msg: string) => void): Promise<string> => {
  if (!process.env.API_KEY) throw new Error("缺少 API 密钥。");

  try {
    onProgress("正在上传视频数据...");
    const videoPart = await fileToGenerativePart(videoFile);
    
    onProgress("Gemini 正在深度分析视频内容（文案/画面/节奏）...");

    const prompt = `
      你是一位拥有百万粉丝的短视频运营专家。请深度分析这个视频素材，解释它为什么能（或不能）成为爆款。
      
      请从以下 4 个维度进行专业拆解，并使用 Markdown 格式输出报告：

      ### 1. 🎣 黄金前3秒 (The Hook)
      - 开头是否立刻抓住了注意力？
      - 使用了什么视觉或听觉钩子？
      - 评分 (1-10) 及改进建议。

      ### 2. 📝 文案与脚本
      - 核心话题是什么？是否具有普世性或争议性？
      - 情绪价值如何？(共鸣/焦虑/快乐/新奇)
      - 提取 1-2 句金句。

      ### 3. 🎬 视觉与剪辑节奏
      - 画面清晰度、色彩风格。
      - 剪辑节奏是否紧凑？是否有无效镜头？
      - BGM 与画面的配合度。

      ### 4. 🚀 爆款优化建议
      - 如果让你重剪这个视频，你会怎么改？
      - 推荐的标题（给 3 个）。
      - 推荐的 Hashtag 标签。

      请保持语气专业、犀利且具有指导意义。
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash', 
      contents: {
        parts: [videoPart, { text: prompt }]
      }
    });

    const text = response.text;
    if (!text) throw new Error("分析失败，未收到 AI 响应。");

    return text;

  } catch (error: any) {
    console.error("Analysis Error:", error);
    throw new Error(error.message || "分析失败。");
  }
};

/**
 * Searches for viral videos using Google Search Grounding.
 */
export const searchViralVideos = async (productName: string, onProgress: (msg: string) => void): Promise<string> => {
  if (!process.env.API_KEY) throw new Error("缺少 API 密钥。");

  try {
    onProgress(`正在全网搜索 "${productName}" 的爆款视频案例 (抖音/快手)...`);

    const prompt = `
      我想为产品 "${productName}" 制作爆款短视频。
      
      请帮我搜索当前互联网上（特别是抖音、快手、小红书、YouTube Shorts）关于 "${productName}" 或同类竞品的**最新爆款视频**、**热门广告**或**病毒式传播案例**。

      请提供一份调研报告，包含：
      1. **爆款案例链接**：请尽可能提供真实的视频链接、博主主页链接或相关报道链接。
      2. **爆点分析**：这些视频为什么火？(是剧情反转？是测评真实？还是特效炫酷？)
      3. **热门脚本套路**：总结出 3 个适合该产品的拍摄脚本模板。
      4. **避坑指南**：同类产品有哪些视频数据很差？原因是什​​么？

      请使用 Markdown 格式输出，链接要可以直接点击。
    `;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash', 
      contents: { text: prompt },
      config: {
        tools: [{ googleSearch: {} }], 
      }
    });

    const text = response.text;
    
    let sourceLinks = "";
    if (response.candidates?.[0]?.groundingMetadata?.groundingChunks) {
        sourceLinks = "\n\n### 🔗 参考来源:\n";
        response.candidates[0].groundingMetadata.groundingChunks.forEach((chunk: any) => {
            if (chunk.web?.uri) {
                sourceLinks += `- [${chunk.web.title || '来源链接'}](${chunk.web.uri})\n`;
            }
        });
    }

    if (!text) throw new Error("搜索失败，未收到响应。");

    return text + sourceLinks;

  } catch (error: any) {
    console.error("Search Error:", error);
    throw new Error(error.message || "搜索失败。");
  }
};

/**
 * Generates an image from text prompt, optionally using a reference image.
 */
export const generateImage = async (prompt: string, referenceImageBase64?: string): Promise<string> => {
  if (!process.env.API_KEY) throw new Error("缺少 API 密钥。");

  try {
    const parts: any[] = [{ text: prompt }];
    
    if (referenceImageBase64) {
        // If reference image exists, add it to parts
        const base64Data = referenceImageBase64.split(',')[1];
        parts.push({
            inlineData: {
                mimeType: 'image/png', // Assuming PNG for canvas exports, or verify mime
                data: base64Data
            }
        });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image',
      contents: {
        parts: parts
      }
    });

    if (response.candidates && response.candidates.length > 0) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }
    }
    
    throw new Error("未生成图片，请尝试优化提示词。");

  } catch (error: any) {
    console.error("Image Gen Error:", error);
    throw new Error(error.message || "生成图片失败。");
  }
};

/**
 * Edits an image using a mask and prompt (Inpainting).
 */
export const editImage = async (imageBase64: string, maskBase64: string, prompt: string): Promise<string> => {
  if (!process.env.API_KEY) throw new Error("缺少 API 密钥。");

  try {
    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash-image', 
      contents: {
        parts: [
          { 
            inlineData: {
              mimeType: 'image/png',
              data: imageBase64
            } 
          },
          { 
            inlineData: {
              mimeType: 'image/png',
              data: maskBase64
            } 
          },
          { text: `Edit the first image based on the mask provided in the second image. ${prompt}` }
        ]
      }
    });

    if (response.candidates && response.candidates.length > 0) {
      for (const part of response.candidates[0].content.parts) {
        if (part.inlineData) {
          return `data:${part.inlineData.mimeType};base64,${part.inlineData.data}`;
        }
      }
    }

    throw new Error("编辑失败，未生成新图片。");

  } catch (error: any) {
    console.error("Image Edit Error:", error);
    throw new Error(error.message || "编辑图片失败。");
  }
};
