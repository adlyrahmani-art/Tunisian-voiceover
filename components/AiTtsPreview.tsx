/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
*/

import React, { useState, useRef, useEffect } from 'react';
import { GoogleGenAI, Modality } from "../genaiProxy";
import { Play, Square, Loader2, Volume2, AlertCircle, ChevronDown } from 'lucide-react';
import { Voice } from '../types';
import AudioVisualizer from './AudioVisualizer';
import { processAudioResponse } from '../utils/audioHelper';

interface AiTtsPreviewProps {
  text: string;
  voices: Voice[];
}

const AiTtsPreview: React.FC<AiTtsPreviewProps> = ({ text, voices }) => {
  const [selectedVoiceName, setSelectedVoiceName] = useState(voices[0]?.name || '');
  const [isPlaying, setIsPlaying] = useState(false);
  const [isPlayingSample, setIsPlayingSample] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<AudioBufferSourceNode | null>(null);
  const sampleAudioRef = useRef<HTMLAudioElement | null>(null);
  const isMountedRef = useRef(true);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      stopAudio();
      stopSampleAudio();
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        audioContextRef.current.close().catch(console.error);
      }
    };
  }, []);

  useEffect(() => {
    if (voices.length > 0 && !voices.find(v => v.name === selectedVoiceName)) {
        setSelectedVoiceName(voices[0].name);
    }
  }, [voices, selectedVoiceName]);

  const stopSampleAudio = () => {
    if (sampleAudioRef.current) {
      try {
        sampleAudioRef.current.pause();
        sampleAudioRef.current.currentTime = 0;
      } catch (e) {}
    }
    if (isMountedRef.current) {
      setIsPlayingSample(false);
    }
  };

  const handleToggleSample = () => {
    const voiceToPlay = voices.find(v => v.name === selectedVoiceName);
    if (!voiceToPlay) return;

    if (isPlayingSample && sampleAudioRef.current) {
      stopSampleAudio();
      return;
    }

    stopAudio();

    if (!sampleAudioRef.current) {
      sampleAudioRef.current = new Audio();
      sampleAudioRef.current.onended = () => {
        if (isMountedRef.current) setIsPlayingSample(false);
      };
      sampleAudioRef.current.onerror = () => {
        if (isMountedRef.current) setIsPlayingSample(false);
      };
    }

    sampleAudioRef.current.src = voiceToPlay.audioSampleUrl;
    sampleAudioRef.current.currentTime = 0;
    sampleAudioRef.current.play()
      .then(() => {
        if (isMountedRef.current) setIsPlayingSample(true);
      })
      .catch((err) => {
        console.error("Sample playback failed:", err);
        if (isMountedRef.current) setIsPlayingSample(false);
      });
  };

  const stopAudio = () => {
    if (sourceNodeRef.current) {
      try { sourceNodeRef.current.stop(); } catch (e) {}
      sourceNodeRef.current = null;
    }
    if (isMountedRef.current) {
      setIsPlaying(false);
    }
  };

  const handlePlay = async (e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    
    stopSampleAudio();
    
    // Prevent multiple clicks while loading
    if (isLoading) return;

    if (isPlaying) {
      stopAudio();
      return;
    }
    
    setIsLoading(true);
    setError(null);
    
    try {
      const ai = new GoogleGenAI({ apiKey: "server-side" });
      const isArabic = /[\u0600-\u06FF]/.test(text);

      const response = await ai.models.generateContent({
        model: "gemini-3.8-flash-lite-tts",
        contents: [
          {
            role: "user",
            parts: [
              {
                text: text,
                speechMetadata: {
                  style: isArabic 
                    ? "Spoken in clear, expressive, authentic Tunisian Arabic dialect (Derja)"
                    : "Clear, expressive and natural speech",
                },
              },
            ],
          },
        ],
        config: {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: { prebuiltVoiceConfig: { voiceName: selectedVoiceName } },
          },
        },
      });
      
      if (!isMountedRef.current) return;

      const audioData = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!audioData) throw new Error("No audio data received from API");

      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      } else if (audioContextRef.current.state === 'suspended') {
        await audioContextRef.current.resume();
      }

      const { buffer } = await processAudioResponse(audioData, audioContextRef.current);
      
      if (!isMountedRef.current) return;

      const source = audioContextRef.current.createBufferSource();
      source.buffer = buffer;
      source.connect(audioContextRef.current.destination);
      source.onended = () => {
        if (isMountedRef.current) setIsPlaying(false);
      };
      
      sourceNodeRef.current = source;
      source.start();
      setIsPlaying(true);

    } catch (err: any) {
      console.error("TTS Error:", err);
      if (isMountedRef.current) setError("Failed to generate speech. Please try again.");
    } finally {
      if (isMountedRef.current) setIsLoading(false);
    }
  };

  return (
    <div className="w-full bg-zinc-50 dark:bg-zinc-900 rounded-xl border border-zinc-200 dark:border-zinc-700 overflow-hidden">
        {/* Header / Controls */}
        <div className="p-4 flex flex-col sm:flex-row gap-4 items-center justify-between bg-white dark:bg-zinc-800 border-b border-zinc-100 dark:border-zinc-700">
            
            {/* Voice Selector with Sample Preview Play Button beside it */}
            <div className="flex items-center gap-2 w-full sm:w-auto">
                <div className="relative group flex-1 sm:w-48">
                    <select
                        value={selectedVoiceName}
                        onChange={(e) => {
                            setSelectedVoiceName(e.target.value);
                            stopSampleAudio();
                        }}
                        className="appearance-none w-full bg-zinc-50 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 text-zinc-700 dark:text-zinc-200 py-2 pl-3 pr-10 rounded-lg text-sm font-medium focus:outline-none focus:ring-2 focus:ring-zinc-200 dark:focus:ring-zinc-600 cursor-pointer transition-all hover:bg-zinc-100 dark:hover:bg-zinc-800"
                        disabled={isLoading || isPlaying}
                    >
                        {voices.map(voice => (
                            <option key={voice.name} value={voice.name}>
                                {voice.name} ({voice.analysis.gender})
                            </option>
                        ))}
                    </select>
                    <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-zinc-400">
                        <ChevronDown size={14} />
                    </div>
                </div>

                {/* Bouton Play Sample pour écouter la voix avant de générer */}
                <button
                    type="button"
                    onClick={handleToggleSample}
                    disabled={isLoading || isPlaying}
                    className={`flex items-center gap-1.5 px-3 py-2 rounded-lg border text-xs font-semibold transition-all shrink-0 select-none ${
                        isPlayingSample
                            ? 'bg-amber-500 text-white border-amber-600 ring-2 ring-amber-300 dark:ring-amber-900 animate-pulse'
                            : 'bg-zinc-50 dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 hover:text-indigo-600 dark:hover:text-indigo-400'
                    }`}
                    title={isPlayingSample ? `إيقاف معاينة صوت ${selectedVoiceName}` : `استمع لنموذج صوت ${selectedVoiceName} قبل الاستعمال`}
                    aria-label="Listen to voice sample"
                >
                    {isPlayingSample ? (
                        <>
                            <Square size={13} className="fill-current text-white" />
                            <span className="font-arabic">إيقاف</span>
                        </>
                    ) : (
                        <>
                            <Play size={13} className="fill-current text-indigo-500" />
                            <span className="font-arabic">معاينة الصوت</span>
                        </>
                    )}
                </button>
            </div>

            {/* Play Button */}
            <button
                onClick={handlePlay}
                disabled={isLoading}
                className={`flex items-center gap-2 px-5 py-2 rounded-full text-sm font-medium transition-all duration-300 transform active:scale-95 ${
                    isPlaying 
                    ? 'bg-zinc-100 dark:bg-zinc-700 text-zinc-900 dark:text-white border border-zinc-200 dark:border-zinc-600 hover:bg-zinc-200 dark:hover:bg-zinc-600' 
                    : 'bg-zinc-900 dark:bg-indigo-600 text-white hover:bg-zinc-800 dark:hover:bg-indigo-500 shadow-md'
                } ${isLoading ? 'cursor-not-allowed opacity-70' : ''}`}
            >
                {isLoading ? (
                    <Loader2 size={16} className="animate-spin" />
                ) : isPlaying ? (
                    <Square size={16} className="fill-current" />
                ) : (
                    <Play size={16} className="fill-current" />
                )}
                <span>{isLoading ? 'Generating...' : isPlaying ? 'Stop Preview' : 'Listen'}</span>
            </button>
        </div>

        {/* Visualizer Area */}
        <div 
            className={`h-24 relative flex items-center justify-center bg-zinc-50 dark:bg-zinc-900 overflow-hidden group ${isLoading ? 'cursor-not-allowed' : 'cursor-pointer'}`} 
            onClick={handlePlay}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => { if(e.key === 'Enter' || e.key === ' ') handlePlay(); }}
            aria-label={isPlaying ? "Stop audio preview" : "Play audio preview"}
        >
             {/* Grid Background */}
             <div className="absolute inset-0 opacity-[0.05] dark:opacity-[0.1]" style={{ backgroundImage: 'radial-gradient(currentColor 1px, transparent 1px)', backgroundSize: '8px 8px' }}></div>
            
             {/* Icon or Visualizer */}
             <div className="w-full h-full absolute inset-0 flex items-center justify-center pointer-events-none">
                 {isPlaying ? (
                     <div className="w-full h-full opacity-80">
                         <AudioVisualizer isPlaying={true} color={document.documentElement.classList.contains('dark') ? '#a5b4fc' : '#18181b'} />
                     </div>
                 ) : (
                     <div className="flex flex-col items-center gap-2 text-zinc-300 dark:text-zinc-600">
                         <Volume2 size={24} />
                         <span className="text-xs font-medium">Click to preview audio</span>
                     </div>
                 )}
             </div>

             {/* Error Message */}
             {error && (
                 <div className="absolute inset-0 bg-zinc-50 dark:bg-zinc-900 flex items-center justify-center text-red-500 dark:text-red-400 gap-2 text-sm z-20">
                     <AlertCircle size={16} />
                     <span>{error}</span>
                 </div>
             )}
        </div>
    </div>
  );
};

export default AiTtsPreview;