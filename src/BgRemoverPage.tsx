import React, { useEffect, useRef, useState } from 'react';

type BgMode = 'transparent' | 'black' | 'white' | 'custom';

export default function BgRemoverPage() {
  const [originalUrl, setOriginalUrl] = useState<string | null>(null);
  const [resultUrl, setResultUrl] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string>('image');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<number>(0);
  const [statusText, setStatusText] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [bgMode, setBgMode] = useState<BgMode>('transparent');
  const [customColor, setCustomColor] = useState<string>('#00d9f5');
  const [dragging, setDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    return () => {
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      if (resultUrl) URL.revokeObjectURL(resultUrl);
    };
  }, [originalUrl, resultUrl]);

  const processFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      setError('Sirf image files (PNG, JPG, WebP) upload karo.');
      return;
    }

    setError(null);
    setLoading(true);
    setProgress(0);
    setStatusText('AI engine is loading please wait...');

    if (originalUrl) URL.revokeObjectURL(originalUrl);
    if (resultUrl) URL.revokeObjectURL(resultUrl);

    const previewUrl = URL.createObjectURL(file);
    setOriginalUrl(previewUrl);
    setResultUrl(null);
    setFileName(file.name.replace(/\.[^/.]+$/, '') || 'cutout');

    try {
      const { removeBackground } = await import('@imgly/background-removal');

      const blob = await removeBackground(file, {
        model: 'isnet_fp16',
        output: { format: 'image/png', quality: 1 },
        progress: (key: string, current: number, total: number) => {
          if (total > 0) {
            const pct = Math.min(100, Math.round((current / total) * 100));
            setProgress(pct);
            if (key.includes('fetch')) {
              setStatusText(`AI model download ho raha hai (1st time only): ${pct}%`);
            } else {
              setStatusText(`Background remove ho raha hai: ${pct}%`);
            }
          }
        },
      });

      const outputUrl = URL.createObjectURL(blob);
      setResultUrl(outputUrl);
      setStatusText('Done!');
    } catch (err) {
      console.error(err);
      setError('Background remove karne mein error aaya. Chhoti ya dusri image try karo.');
    } finally {
      setLoading(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) processFile(file);
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) processFile(file);
  };

  const handleDownload = async () => {
    if (!resultUrl) return;

    // Direct transparent PNG download
    if (bgMode === 'transparent') {
      const a = document.createElement('a');
      a.href = resultUrl;
      a.download = `${fileName}-no-bg.png`;
      a.click();
      return;
    }

    // Solid color background export via Canvas
    const img = new Image();
    img.src = resultUrl;
    await new Promise((resolve) => {
      img.onload = resolve;
    });

    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth;
    canvas.height = img.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle =
      bgMode === 'black' ? '#000000' : bgMode === 'white' ? '#ffffff' : customColor;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0);

    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${fileName}-${bgMode}-bg.png`;
    a.click();
  };

  const getPreviewBgStyle = (): React.CSSProperties => {
    if (bgMode === 'black') return { background: '#000000' };
    if (bgMode === 'white') return { background: '#ffffff' };
    if (bgMode === 'custom') return { background: customColor };
    return {
      backgroundImage:
        'linear-gradient(45deg, #1f2430 25%, transparent 25%), linear-gradient(-45deg, #1f2430 25%, transparent 25%), linear-gradient(45deg, transparent 75%, #1f2430 75%), linear-gradient(-45deg, transparent 75%, #1f2430 75%)',
      backgroundSize: '20px 20px',
      backgroundPosition: '0 0, 0 10px, 10px -10px, -10px 0px',
      backgroundColor: '#12161f',
    };
  };

  return (
    <>
      <style>{`
        .vip-bg-root {
          min-height: 100vh;
          background: #0d0f12;
          color: #fff;
          padding: 28px 16px;
          font-family: system-ui, -apple-system, sans-serif;
          display: flex;
          flex-direction: column;
          align-items: center;
        }
        .vip-bg-wrap {
          width: 100%;
          max-width: 960px;
        }
        .vip-bg-header {
          text-align: center;
          margin-bottom: 24px;
        }
        .vip-bg-tag {
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 2.5px;
          color: #00f5a0;
          text-transform: uppercase;
        }
        .vip-bg-title {
          font-size: clamp(24px, 4vw, 34px);
          font-weight: 800;
          margin: 6px 0 6px;
        }
        .vip-bg-sub {
          font-size: 13px;
          color: #94a3b8;
        }
        .vip-dropzone {
          border: 2px dashed #2e3646;
          background: #141820;
          border-radius: 16px;
          padding: 36px 20px;
          text-align: center;
          cursor: pointer;
          transition: all 0.2s ease;
          margin-bottom: 20px;
        }
        .vip-dropzone:hover, .vip-dropzone.drag {
          border-color: #00d9f5;
          background: #171e2a;
        }
        .vip-progress-wrap {
          background: #161920;
          border: 1px solid #262b36;
          border-radius: 12px;
          padding: 16px;
          margin-bottom: 20px;
          text-align: center;
        }
        .vip-progress-track {
          width: 100%;
          height: 8px;
          background: #232936;
          border-radius: 999px;
          overflow: hidden;
          margin-top: 10px;
        }
        .vip-progress-fill {
          height: 100%;
          background: linear-gradient(90deg, #00d9f5, #00f5a0);
          transition: width 0.2s ease;
        }
        .vip-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
          gap: 16px;
          margin-bottom: 20px;
        }
        .vip-panel {
          background: #161920;
          border: 1px solid #262b36;
          border-radius: 14px;
          padding: 14px;
          display: flex;
          flex-direction: column;
        }
        .vip-panel-label {
          font-size: 12px;
          font-weight: 700;
          color: #94a3b8;
          margin-bottom: 10px;
          letter-spacing: 1px;
          text-transform: uppercase;
        }
        .vip-img-box {
          width: 100%;
          min-height: 280px;
          max-height: 420px;
          border-radius: 10px;
          display: flex;
          align-items: center;
          justify-content: center;
          overflow: hidden;
          background: #0d0f12;
        }
        .vip-img-box img {
          max-width: 100%;
          max-height: 400px;
          object-fit: contain;
        }
        .vip-controls {
          background: #161920;
          border: 1px solid #262b36;
          border-radius: 14px;
          padding: 16px;
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          align-items: center;
          justify-content: space-between;
        }
        .vip-btn-group {
          display: flex;
          gap: 8px;
          flex-wrap: wrap;
          align-items: center;
        }
        .vip-chip {
          padding: 8px 14px;
          border-radius: 8px;
          border: 1px solid #2e3646;
          background: #202632;
          color: #e2e8f0;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
        }
        .vip-chip.active {
          border-color: #00f5a0;
          color: #00f5a0;
          background: rgba(0, 245, 160, 0.12);
        }
        .vip-dl-btn {
          padding: 11px 22px;
          border-radius: 8px;
          border: none;
          background: linear-gradient(90deg, #00d9f5, #00f5a0);
          color: #000;
          font-size: 14px;
          font-weight: 800;
          cursor: pointer;
        }
        .vip-dl-btn:hover { filter: brightness(1.08); }
        .vip-err {
          background: rgba(255, 46, 76, 0.14);
          border: 1px solid rgba(255, 46, 76, 0.4);
          color: #ff6b81;
          padding: 12px;
          border-radius: 10px;
          margin-bottom: 16px;
          text-align: center;
          font-size: 13px;
        }
      `}</style>

      <main className="vip-bg-root">
        <div className="vip-bg-wrap">
          <div className="vip-bg-header">
            <div className="vip-bg-tag">Vision in Pixels • Tools</div>
            <h1 className="vip-bg-title">AI Background Remover</h1>
            <p className="vip-bg-sub">
              100% Browser-based • Unlimited HD PNG • Zero Watermark
            </p>
          </div>

          <div
            className={`vip-dropzone ${dragging ? 'drag' : ''}`}
            onClick={() => fileInputRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>
              Click to Upload ya Photo yahan Drag & Drop karo
            </div>
            <div style={{ fontSize: 12, color: '#64748b' }}>
              PNG, JPG, WebP supported — photo kahin upload nahi hoti, locally process hoti hai
            </div>
          </div>

          {error && <div className="vip-err">{error}</div>}

          {loading && (
            <div className="vip-progress-wrap">
              <div style={{ fontSize: 14, fontWeight: 600, color: '#e2e8f0' }}>
                {statusText || 'Processing...'}
              </div>
              <div className="vip-progress-track">
                <div
                  className="vip-progress-fill"
                  style={{ width: `${Math.max(progress, 8)}%` }}
                />
              </div>
            </div>
          )}

          {originalUrl && (
            <div className="vip-grid">
              <div className="vip-panel">
                <div className="vip-panel-label">Original</div>
                <div className="vip-img-box">
                  <img src={originalUrl} alt="Original" />
                </div>
              </div>

              <div className="vip-panel">
                <div className="vip-panel-label">Cutout Result</div>
                <div className="vip-img-box" style={getPreviewBgStyle()}>
                  {resultUrl ? (
                    <img src={resultUrl} alt="Background Removed" />
                  ) : (
                    <span style={{ color: '#64748b', fontSize: 13 }}>
                      {loading ? 'Cutting subject...' : 'Waiting...'}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {resultUrl && (
            <div className="vip-controls">
              <div className="vip-btn-group">
                <span style={{ fontSize: 12, color: '#94a3b8', marginRight: 4 }}>
                  Background:
                </span>
                {(['transparent', 'black', 'white', 'custom'] as BgMode[]).map((mode) => (
                  <button
                    key={mode}
                    className={`vip-chip ${bgMode === mode ? 'active' : ''}`}
                    onClick={() => setBgMode(mode)}
                  >
                    {mode === 'transparent'
                      ? 'Transparent'
                      : mode === 'black'
                      ? 'Black (LED)'
                      : mode === 'white'
                      ? 'White'
                      : 'Custom'}
                  </button>
                ))}
                {bgMode === 'custom' && (
                  <input
                    type="color"
                    value={customColor}
                    onChange={(e) => setCustomColor(e.target.value)}
                    style={{
                      width: 36,
                      height: 34,
                      border: 'none',
                      background: 'transparent',
                      cursor: 'pointer',
                    }}
                  />
                )}
              </div>

              <button className="vip-dl-btn" onClick={handleDownload}>
                Download HD PNG ↓
              </button>
            </div>
          )}
        </div>
      </main>
    </>
  );
}