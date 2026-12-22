/**
 * 最近錄影輸出紀錄清單元件（RecentRecordings）
 *
 * 用途說明：
 * - 顯示最近已輸出至桌面或指定資料夾的 MP4 / WebM 影片，提供「立即播放」、「開啟資料夾」與「移除紀錄」快捷操作。
 */
import React from 'react';
import {
  FilmStrip,
  FolderOpen,
  Play,
  Trash,
} from '@phosphor-icons/react';
import { RecordingRecord } from '../types/app';
import { formatDuration, formatFileSize } from '../utils/theme';

interface RecentRecordingsProps {
  records: RecordingRecord[];
  onPlay: (filePath: string) => void;
  onReveal: (filePath: string) => void;
  onDelete: (id: string) => void;
}

export const RecentRecordings: React.FC<RecentRecordingsProps> = ({
  records,
  onPlay,
  onReveal,
  onDelete,
}) => {
  if (records.length === 0) {
    return (
      <section className="rounded-xl tech-panel p-4">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-fg">
            <FilmStrip size={16} className="text-primary" />
            <span>最近輸出影片</span>
          </div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-fg-muted">
            0 FILES
          </span>
        </div>
        <div className="flex items-center gap-3 px-3 py-3 rounded-lg bg-surface-muted/40 border border-dashed border-border/70">
          <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <FilmStrip size={16} weight="duotone" />
          </div>
          <p className="text-xs text-fg-muted leading-relaxed">
            尚未有錄影紀錄。按下「開始錄影」，停止後將自動輸出標準 MP4 至指定資料夾。
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-xl tech-panel p-4">
      <div className="flex items-center justify-between mb-2.5">
        <div className="flex items-center gap-2 text-xs font-semibold text-fg">
          <FilmStrip size={16} className="text-primary" />
          <span>最近輸出影片（{records.length}）</span>
        </div>
      </div>

      <div className="space-y-2 max-h-[156px] overflow-y-auto pr-1">
        {records.map((rec) => (
          <div
            key={rec.id}
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-surface-muted/60 border border-border/70 hover:border-primary/40 transition-colors"
          >
            <div className="min-w-0">
              <div className="text-xs font-medium text-fg truncate" title={rec.filePath}>
                {rec.fileName}
              </div>
              <div className="flex items-center gap-2 text-[11px] text-fg-muted font-mono tabular-nums mt-0.5">
                <span className="uppercase px-1.5 py-0.2 rounded bg-primary/10 text-primary font-semibold">
                  {rec.format}
                </span>
                <span>{formatDuration(rec.durationMs)}</span>
                <span>•</span>
                <span>{formatFileSize(rec.sizeBytes)}</span>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => onPlay(rec.filePath)}
                title="以預設播放器開啟影片"
                aria-label="播放影片"
                className="p-1.5 rounded-lg text-fg-muted hover:text-primary hover:bg-surface cursor-pointer transition-colors"
              >
                <Play size={14} weight="fill" />
              </button>
              <button
                type="button"
                onClick={() => onReveal(rec.filePath)}
                title="在檔案總管中顯示"
                aria-label="開啟所在資料夾"
                className="p-1.5 rounded-lg text-fg-muted hover:text-fg hover:bg-surface cursor-pointer transition-colors"
              >
                <FolderOpen size={14} />
              </button>
              <button
                type="button"
                onClick={() => onDelete(rec.id)}
                title="從紀錄清單移除（不刪除檔案）"
                aria-label="移除紀錄"
                className="p-1.5 rounded-lg text-fg-muted hover:text-recording hover:bg-surface cursor-pointer transition-colors"
              >
                <Trash size={14} />
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
};
