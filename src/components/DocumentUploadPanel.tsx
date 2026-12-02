import React, { useRef, useState } from 'react';
import {
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  FileImage,
  FileSpreadsheet,
  FileText,
  GitBranch,
  Loader2,
  Maximize2,
  Minimize2,
  Presentation,
  Trash2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import type { ParsedPptxDocument, UploadedProcessDocument } from '../types/workflow';
import { formatBytes, rasterizeSvgToPngDataUrl } from '../utils/documentUtils';

interface DocumentUploadPanelProps {
  document: UploadedProcessDocument | null;
  onDocumentLoaded: (doc: UploadedProcessDocument) => void;
  onRemoveDocument: () => void;
}

const ACCEPTED_EXTENSIONS = ['.pdf', '.pptx', '.png', '.jpg', '.jpeg'];

export function DocumentUploadPanel({
  document,
  onDocumentLoaded,
  onRemoveDocument,
}: DocumentUploadPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [activeSlideIndex, setActiveSlideIndex] = useState(0);
  const [zoomPercent, setZoomPercent] = useState(100);
  const [showPptxTopology, setShowPptxTopology] = useState(false);
  const [isExpandedPreview, setIsExpandedPreview] = useState(false);

  const handleSelectedFile = async (file: File) => {
    setUploadError(null);
    const lowerName = file.name.toLowerCase();
    const isAllowed = ACCEPTED_EXTENSIONS.some((ext) => lowerName.endsWith(ext));

    if (!isAllowed) {
      setUploadError(
        `"${file.name}" is an unsupported file type. Please upload PDF, PPTX, PNG, JPG, or JPEG.`
      );
      return;
    }

    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append('utf8FileName', file.name);
      formData.append('file', file);

      const response = await fetch('/api/parse-document', {
        method: 'POST',
        body: formData,
      });

      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload?.error || 'The file could not be processed by the server.');
      }

      const fileKind = payload.fileKind as UploadedProcessDocument['fileKind'];
      let previewUrl: string | undefined;
      let pptxData: ParsedPptxDocument | undefined = payload.pptxData;

      if (fileKind === 'png' || fileKind === 'jpg' || fileKind === 'pdf') {
        previewUrl = URL.createObjectURL(file);
      } else if (fileKind === 'pptx' && pptxData) {
        // Rasterize each PPTX slide SVG into PNG in-browser so Gemini receives exact visual arrows & layout
        const enrichedSlides = await Promise.all(
          pptxData.slides.map(async (slide) => {
            const pngDataUrl = await rasterizeSvgToPngDataUrl(
              slide.svgMarkup,
              slide.widthPx,
              slide.heightPx
            );
            return {
              ...slide,
              rasterizedPngDataUrl: pngDataUrl,
            };
          })
        );
        pptxData = {
          ...pptxData,
          slides: enrichedSlides,
        };
      }

      const uploadedDoc: UploadedProcessDocument = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
        fileName: payload.fileName || file.name,
        fileKind,
        mimeType: payload.mimeType,
        sizeBytes: payload.sizeBytes ?? file.size,
        uploadedAt: new Date().toISOString(),
        previewUrl,
        base64Data: payload.base64Data,
        pptxData,
      };

      setActiveSlideIndex(0);
      setZoomPercent(100);
      setShowPptxTopology(false);
      onDocumentLoaded(uploadedDoc);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'An unexpected error occurred while uploading the file.';
      setUploadError(msg);
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void handleSelectedFile(file);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void handleSelectedFile(file);
    }
  };

  const renderFileKindIcon = (kind: UploadedProcessDocument['fileKind']) => {
    switch (kind) {
      case 'pptx':
        return <Presentation className="h-5 w-5 text-[#1E3A8A]" />;
      case 'pdf':
        return <FileText className="h-5 w-5 text-[#1E3A8A]" />;
      default:
        return <FileImage className="h-5 w-5 text-[#1E3A8A]" />;
    }
  };

  const activeSlide =
    document?.fileKind === 'pptx' && document.pptxData
      ? document.pptxData.slides[activeSlideIndex] ?? document.pptxData.slides[0]
      : null;

  return (
    <section
      aria-label="Process Map Document Upload and Preview"
      className="bg-white border border-slate-200 rounded-xl overflow-hidden"
    >
      {/* Navy Section Header */}
      <div className="bg-[#0F2547] px-5 py-3.5 flex items-center justify-between gap-4">
        <div>
          <h2 className="text-sm font-semibold text-white tracking-tight">
            Enterprise Process Map Document
          </h2>
          <p className="text-xs text-slate-300 mt-0.5">
            Upload a process diagram in PDF, PPTX, PNG, or JPG/JPEG format
          </p>
        </div>

        {document && (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="px-3 py-1.5 text-xs font-medium rounded-md bg-white/10 text-white hover:bg-white/20 transition-colors whitespace-nowrap shrink-0"
            >
              Replace Document
            </button>
            <button
              type="button"
              onClick={onRemoveDocument}
              className="p-1.5 rounded-md bg-white/10 text-slate-200 hover:bg-rose-500/80 hover:text-white transition-colors"
              title="Remove uploaded document"
              aria-label="Remove uploaded document"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".pdf,.pptx,.png,.jpg,.jpeg,application/pdf,application/vnd.openxmlformats-officedocument.presentationml.presentation,image/png,image/jpeg"
        onChange={handleInputChange}
        className="hidden"
      />

      {uploadError && (
        <div
          role="alert"
          className="mx-5 mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-2.5 text-sm text-rose-800"
        >
          <AlertCircle className="h-4 w-4 text-rose-600 mt-0.5 shrink-0" />
          <span>{uploadError}</span>
        </div>
      )}

      {!document ? (
        <div className="p-5">
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            onClick={() => !isUploading && fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if ((e.key === 'Enter' || e.key === ' ') && !isUploading) {
                e.preventDefault();
                fileInputRef.current?.click();
              }
            }}
            className={`cursor-pointer rounded-lg border border-dashed px-6 py-9 text-center transition-colors ${
              isDragging
                ? 'border-[#1E3A8A] bg-[#EFF6FF]'
                : 'border-slate-300 bg-slate-50/70 hover:border-[#1E3A8A] hover:bg-[#EFF6FF]/50'
            }`}
          >
            {isUploading ? (
              <div className="flex flex-col items-center gap-2.5">
                <Loader2 className="h-8 w-8 text-[#1E3A8A] animate-spin" />
                <p className="text-sm font-medium text-[#0F2547]">
                  Parsing document and preparing visual layout...
                </p>
              </div>
            ) : (
              <div className="flex flex-col items-center gap-2.5">
                <div className="h-11 w-11 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center">
                  <Upload className="h-5 w-5 text-[#1E3A8A]" />
                </div>
                <div>
                  <p className="text-sm font-semibold text-[#0F2547]">
                    Drag and drop your process map here, or click to select a file
                  </p>
                  <p className="text-xs text-slate-500 mt-1">
                    Supported formats: PDF · PPTX (diagram arrows and connections preserved) · PNG · JPG / JPEG
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="p-5 space-y-4">
          {/* File Metadata Bar — clean unboxed typography */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-slate-200">
            <div className="flex items-center gap-3 min-w-0">
              <div className="h-9 w-9 rounded-lg bg-[#EFF6FF] border border-[#BFDBFE] flex items-center justify-center shrink-0">
                {renderFileKindIcon(document.fileKind)}
              </div>
              <div className="min-w-0">
                <div
                  className="text-sm font-semibold text-[#0F2547] truncate"
                  title={document.fileName}
                >
                  {document.fileName}
                </div>
                <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2 tabular-nums">
                  <span>{document.fileKind.toUpperCase()}</span>
                  <span aria-hidden="true">·</span>
                  <span>{formatBytes(document.sizeBytes)}</span>
                  {document.pptxData && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span>
                        {document.pptxData.slideCount}{' '}
                        {document.pptxData.slideCount === 1 ? 'Slide' : 'Slides'}
                      </span>
                      {activeSlide && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>
                            {activeSlide.nodes.length}{' '}
                            {activeSlide.nodes.length === 1 ? 'Element' : 'Elements'},{' '}
                            {activeSlide.connections.length}{' '}
                            {activeSlide.connections.length === 1
                              ? 'Arrow/Connection'
                              : 'Arrows/Connections'}
                          </span>
                        </>
                      )}
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Preview Controls */}
            <div className="flex items-center gap-2 shrink-0">
              {(document.fileKind === 'png' ||
                document.fileKind === 'jpg' ||
                document.fileKind === 'pptx') && (
                <div className="flex items-center border border-slate-200 rounded-md bg-slate-50">
                  <button
                    type="button"
                    onClick={() => setZoomPercent((z) => Math.max(50, z - 20))}
                    className="p-1.5 text-slate-600 hover:text-[#0F2547]"
                    title="Zoom Out"
                    aria-label="Zoom Out"
                  >
                    <ZoomOut className="h-3.5 w-3.5" />
                  </button>
                  <span className="px-2 text-xs font-mono tabular-nums text-slate-700">
                    {zoomPercent}%
                  </span>
                  <button
                    type="button"
                    onClick={() => setZoomPercent((z) => Math.min(200, z + 20))}
                    className="p-1.5 text-slate-600 hover:text-[#0F2547]"
                    title="Zoom In"
                    aria-label="Zoom In"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {document.fileKind === 'pptx' && (
                <button
                  type="button"
                  onClick={() => setShowPptxTopology((prev) => !prev)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                    showPptxTopology
                      ? 'bg-[#EFF6FF] border-[#93C5FD] text-[#1E3A8A]'
                      : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <GitBranch className="h-3.5 w-3.5" />
                  <span>Arrows & Connections</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsExpandedPreview((prev) => !prev)}
                className="p-1.5 rounded-md border border-slate-200 text-slate-600 hover:text-[#0F2547] hover:bg-slate-50"
                title={isExpandedPreview ? 'Collapse Preview' : 'Expand Preview'}
                aria-label={isExpandedPreview ? 'Collapse Preview' : 'Expand Preview'}
              >
                {isExpandedPreview ? (
                  <Minimize2 className="h-4 w-4" />
                ) : (
                  <Maximize2 className="h-4 w-4" />
                )}
              </button>
            </div>
          </div>

          {/* Preview Viewport */}
          {(document.fileKind === 'png' || document.fileKind === 'jpg') &&
            document.previewUrl && (
              <div
                className={`overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-center justify-center ${
                  isExpandedPreview ? 'h-[560px]' : 'h-[320px]'
                }`}
              >
                <img
                  src={document.previewUrl}
                  alt={document.fileName}
                  style={{ width: `${zoomPercent}%`, maxWidth: 'none' }}
                  className="rounded shadow-xs object-contain bg-white"
                />
              </div>
            )}

          {document.fileKind === 'pdf' && document.previewUrl && (
            <div
              className={`rounded-lg border border-slate-200 overflow-hidden bg-slate-100 ${
                isExpandedPreview ? 'h-[620px]' : 'h-[380px]'
              }`}
            >
              <iframe
                src={document.previewUrl}
                title={`PDF Preview: ${document.fileName}`}
                className="w-full h-full border-0"
              />
            </div>
          )}

          {document.fileKind === 'pptx' && document.pptxData && activeSlide && (
            <div className="space-y-3">
              {/* Slide Pagination */}
              {document.pptxData.slideCount > 1 && (
                <div className="flex items-center justify-between bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
                  <button
                    type="button"
                    onClick={() => setActiveSlideIndex((idx) => Math.max(0, idx - 1))}
                    disabled={activeSlideIndex === 0}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 bg-white text-slate-700 disabled:opacity-40 flex items-center gap-1"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Previous Slide</span>
                  </button>

                  <div className="text-xs font-medium text-[#0F2547] tabular-nums">
                    Slide {activeSlide.slideNumber} / {document.pptxData.slideCount} —{' '}
                    <span className="text-slate-600">{activeSlide.title}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlideIndex((idx) =>
                        Math.min(document.pptxData!.slideCount - 1, idx + 1)
                      )
                    }
                    disabled={activeSlideIndex >= document.pptxData.slideCount - 1}
                    className="px-2.5 py-1 text-xs font-medium rounded border border-slate-200 bg-white text-slate-700 disabled:opacity-40 flex items-center gap-1"
                  >
                    <span>Next Slide</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* SVG Slide Renderer */}
              <div
                className={`overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-4 flex items-center justify-center ${
                  isExpandedPreview ? 'h-[560px]' : 'h-[340px]'
                }`}
              >
                <div
                  style={{ width: `${zoomPercent}%`, minWidth: '480px' }}
                  className="bg-white border border-slate-200 rounded shadow-xs overflow-hidden"
                  dangerouslySetInnerHTML={{ __html: activeSlide.svgMarkup }}
                />
              </div>

              {/* Structural Topology & Arrows Inspector */}
              {showPptxTopology && (
                <div className="rounded-lg border border-[#BFDBFE] bg-[#EFF6FF]/60 p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold text-[#0F2547]">
                      Preserved PPTX Diagram Structure, Arrows, and Connections (Slide{' '}
                      {activeSlide.slideNumber})
                    </h3>
                    <span className="text-xs font-mono text-[#1E3A8A] tabular-nums">
                      {activeSlide.nodes.length}{' '}
                      {activeSlide.nodes.length === 1 ? 'Element' : 'Elements'} ·{' '}
                      {activeSlide.connections.length}{' '}
                      {activeSlide.connections.length === 1 ? 'Connection' : 'Connections'}
                    </span>
                  </div>

                  {activeSlide.connections.length > 0 ? (
                    <div className="overflow-x-auto bg-white border border-slate-200 rounded-md">
                      <table className="w-full text-xs text-left">
                        <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <tr>
                            <th className="px-3 py-2 font-semibold">Connector Type</th>
                            <th className="px-3 py-2 font-semibold">Source Element</th>
                            <th className="px-3 py-2 font-semibold">Arrow Direction</th>
                            <th className="px-3 py-2 font-semibold">Target Element</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {activeSlide.connections.map((conn) => (
                            <tr key={conn.id} className="hover:bg-slate-50">
                              <td className="px-3 py-2 font-mono text-slate-700">
                                {conn.geometry}
                              </td>
                              <td className="px-3 py-2 text-slate-900">
                                {conn.fromNodeLabel || conn.fromNodeId || 'Unbound start'}
                              </td>
                              <td className="px-3 py-2 text-[#1E3A8A] font-medium">
                                {conn.arrowStart !== 'none' && conn.arrowEnd !== 'none'
                                  ? 'Bidirectional'
                                  : conn.arrowEnd !== 'none'
                                    ? 'Forward Arrow (→)'
                                    : conn.arrowStart !== 'none'
                                      ? 'Reverse Arrow (←)'
                                      : 'Undirected Line'}
                              </td>
                              <td className="px-3 py-2 text-slate-900">
                                {conn.toNodeLabel || conn.toNodeId || 'Unbound end'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <p className="text-xs text-slate-600">
                      No explicit connector objects were detected on this slide; shape positions and text have been preserved visually.
                    </p>
                  )}

                  {activeSlide.tables.length > 0 && (
                    <div className="flex items-center gap-1.5 text-xs text-[#1E3A8A]">
                      <FileSpreadsheet className="h-3.5 w-3.5" />
                      <span>
                        {activeSlide.tables.length} embedded{' '}
                        {activeSlide.tables.length === 1 ? 'table' : 'tables'} inside this slide{' '}
                        {activeSlide.tables.length === 1 ? 'was' : 'were'} also included in the analysis context.
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
