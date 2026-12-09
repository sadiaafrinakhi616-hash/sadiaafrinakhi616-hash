import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AreaSeries,
  BarSeries,
  CandlestickSeries,
  ColorType,
  CrosshairMode,
  LineStyle,
  TickMarkType,
  createChart,
  type IChartApi,
  type IPriceLine,
  type ISeriesApi,
  type MouseEventParams,
  type Time,
  type UTCTimestamp,
} from 'lightweight-charts';
import {
  ArrowDown,
  ArrowUp,
  Briefcase,
  CandlestickChart,
  ChevronRight,
  Crosshair,
  Info,
  Minus,
  MoreHorizontal,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from 'lucide-react';
import {
  ASSET_MAP,
  DEFAULT_ASSET_PAYOUTS,
  TIMEFRAME_OPTIONS,
  buildTradingViewWidgetUrl,
  formatAssetPrice,
  getTradingViewSymbol,
  isForexMarketOpenUtc,
  isOtcSymbol,
  isRealMarketSymbol,
  type AccountMode,
  type ActiveTrade,
  type AssetPayoutMap,
  type AssetSymbol,
  type OtcControlMap,
  type Timeframe,
} from '../shared/trading';
import { SmoothOTCEngine } from '../shared/otcEngine';
import {
  buildClientFallbackCandles,
  parseApiResponse,
  resolveApiUrl,
  stepClientFallbackCandle,
} from '../utils/apiClient';
import {
  CHART_ZOOM_MAX_BAR_SPACING,
  CHART_ZOOM_MIN_BAR_SPACING,
  CHART_ZOOM_STORAGE_KEY,
  clampBarSpacing,
  clampRightOffset,
  computeCandleAnchorBarTime,
  computeCandleTimerCoordinates,
  computeFutureTimeCoordinate,
  computeZoomStepSpacing,
  detectSupportResistanceLevels,
  doesPointOverlapBoxes,
  estimateEntryPillWidth,
  findVisibleSwingExtremes,
  formatCandleCountdown,
  formatEntryPillAmount,
  getCandleRemainingSeconds,
  getDefaultChartZoom,
  layoutHorizontalEntryPills,
  parseSavedChartZoom,
  resolveTimeCoordinateStable,
  shouldAutoScrollToLiveCandle,
  type OverlayBox,
} from '../utils/chartOverlay';
import {
  computeHeikenAshiCandles,
  computeNextHeikenAshiBar,
  mergeCandleBar,
  type Candle,
  type ChartStyle,
} from '../utils/candles';
import {
  formatTimeWithOffset,
  formatUtcOffsetTag,
  getChartThemePalette,
  type ThemeTemplate,
} from '../utils/platformSettings';
import {
  DRAWING_TOOLS,
  DRAWING_TOOL_MAP,
  computeParallelChannelLines,
  computePitchfanGeometry,
  computePitchforkGeometry,
  computeTrendAngleDeg,
  extendRayToBounds,
  loadDrawingsForSymbol,
  saveDrawingsForSymbol,
  type ChartDrawing,
  type DrawingAnchor,
  type DrawingToolType,
  type ScreenPoint,
} from '../utils/chartDrawings';
import { AssetSelector, type TickerQuote } from './AssetSelector';

interface TradingChartProps {
  selectedSymbol: AssetSymbol;
  onSelectSymbol: (symbol: AssetSymbol) => void;
  timeframe: Timeframe;
  onChangeTimeframe: (tf: Timeframe) => void;
  quotes: Record<AssetSymbol, TickerQuote>;
  payouts?: AssetPayoutMap;
  otcControls?: OtcControlMap;
  onLivePrice: (symbol: AssetSymbol, price: number) => void;
  activeTrades: ActiveTrade[];
  clockOffsetMs?: number;
  accountMode?: AccountMode;
  forexMarketOpen?: boolean;
  otcFeedMode?: 'EXTERNAL_API_LIVE' | 'SMOOTH_INTERNAL_ENGINE';
  onOpenMobileTrades?: () => void;
  mobileTradesCount?: number;
  chartStyle?: ChartStyle;
  onChangeChartStyle?: (style: ChartStyle) => void;
  themeTemplate?: ThemeTemplate;
  gridOpacity?: number;
  autoScrolling?: boolean;
  timezoneOffsetMinutes?: number;
}

interface ChartGeometryState {
  width: number;
  height: number;
  latestBarX: number | null;
  barSpacing: number;
}

type ActiveChartSeries =
  | ISeriesApi<'Candlestick'>
  | ISeriesApi<'Bar'>
  | ISeriesApi<'Area'>;

function formatChartAxisTimestamp(
  timeValue: Time,
  offsetMinutes: number,
  includeSeconds: boolean
): string {
  const sec = typeof timeValue === 'number' ? timeValue : Number(timeValue);
  if (!Number.isFinite(sec)) return '';
  return formatTimeWithOffset(sec * 1000, offsetMinutes, includeSeconds);
}

export const TradingChart: React.FC<TradingChartProps> = ({
  selectedSymbol,
  onSelectSymbol,
  timeframe,
  onChangeTimeframe,
  quotes,
  payouts,
  otcControls,
  onLivePrice,
  activeTrades,
  clockOffsetMs = 0,
  accountMode = 'DEMO',
  forexMarketOpen = isForexMarketOpenUtc().open,
  otcFeedMode = 'SMOOTH_INTERNAL_ENGINE',
  onOpenMobileTrades,
  mobileTradesCount,
  chartStyle: controlledChartStyle,
  onChangeChartStyle,
  themeTemplate = 'full_night',
  gridOpacity = 8,
  autoScrolling = true,
  timezoneOffsetMinutes = 0,
}) => {
  const [uncontrolledChartStyle, setUncontrolledChartStyle] = useState<ChartStyle>('candles');
  const chartStyle = controlledChartStyle ?? uncontrolledChartStyle;
  const handleSelectChartStyle = useCallback(
    (next: ChartStyle) => {
      if (onChangeChartStyle) {
        onChangeChartStyle(next);
      } else {
        setUncontrolledChartStyle(next);
      }
    },
    [onChangeChartStyle]
  );

  const chartContainerRef = useRef<HTMLDivElement>(null);
  const chartApiRef = useRef<IChartApi | null>(null);
  const seriesRef = useRef<ActiveChartSeries | null>(null);
  const seriesKindRef = useRef<ChartStyle>(chartStyle);
  const srLinesRef = useRef<IPriceLine[]>([]);
  const candlesRef = useRef<Candle[]>([]);
  const haCandlesRef = useRef<Candle[]>([]);
  const rawCandleMapRef = useRef<Map<number, Candle>>(new Map());
  const autoScrollRef = useRef(autoScrolling);
  const autoScrollEnabledRef = useRef(autoScrolling);
  autoScrollEnabledRef.current = autoScrolling;
  const timezoneOffsetRef = useRef(timezoneOffsetMinutes);
  timezoneOffsetRef.current = timezoneOffsetMinutes;
  const chartStyleRef = useRef<ChartStyle>(chartStyle);
  chartStyleRef.current = chartStyle;
  const onLivePriceRef = useRef(onLivePrice);
  onLivePriceRef.current = onLivePrice;
  const clockOffsetRef = useRef(clockOffsetMs);
  clockOffsetRef.current = clockOffsetMs;

  // Imperative overlay refs (updated via rAF in lockstep with Lightweight Charts canvas)
  const overlaySvgRef = useRef<SVGSVGElement | null>(null);
  const candleGuideLineRef = useRef<SVGLineElement | null>(null);
  const endGuideLineRef = useRef<SVGLineElement | null>(null);
  const beginLabelRef = useRef<HTMLDivElement | null>(null);
  const endLabelRef = useRef<HTMLDivElement | null>(null);
  const candleTimerBoxRef = useRef<HTMLDivElement | null>(null);
  const candleTimerTextRef = useRef<HTMLSpanElement | null>(null);
  const clockTextRef = useRef<HTMLSpanElement | null>(null);
  const swingHighBoxRef = useRef<HTMLDivElement | null>(null);
  const swingHighTextRef = useRef<HTMLSpanElement | null>(null);
  const swingLowBoxRef = useRef<HTMLDivElement | null>(null);
  const swingLowTextRef = useRef<HTMLSpanElement | null>(null);

  interface TradeDomRefs {
    preLine: SVGLineElement | null;
    vLine: SVGLineElement | null;
    mainLine: SVGLineElement | null;
    pill: HTMLDivElement | null;
    dotStart: HTMLDivElement | null;
    dotEnd: HTMLDivElement | null;
  }
  const tradeDomRefsMap = useRef<Map<string, TradeDomRefs>>(new Map());
  const getOrCreateTradeRefs = useCallback((tradeId: string): TradeDomRefs => {
    let existing = tradeDomRefsMap.current.get(tradeId);
    if (!existing) {
      existing = {
        preLine: null,
        vLine: null,
        mainLine: null,
        pill: null,
        dotStart: null,
        dotEnd: null,
      };
      tradeDomRefsMap.current.set(tradeId, existing);
    }
    return existing;
  }, []);

  const geometryRef = useRef<ChartGeometryState>({
    width: 0,
    height: 0,
    latestBarX: null,
    barSpacing: 11,
  });
  const syncOverlayRafRef = useRef<number | null>(null);
  const syncOverlayFnRef = useRef<() => void>(() => {});
  const savedZoomRef = useRef<{ barSpacing: number; rightOffset: number; hasSaved: boolean }>({
    barSpacing: 11,
    rightOffset: 11,
    hasSaved: false,
  });
  const zoomPersistTimerRef = useRef<number | null>(null);

  const [seriesVersion, setSeriesVersion] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  const [chartViewMode, setChartViewMode] = useState<'interactive' | 'tradingview'>('interactive');
  const [showSupportResistance, setShowSupportResistance] = useState(true);
  const [candleCount, setCandleCount] = useState(0);
  const [latestBar, setLatestBar] = useState<Candle | null>(null);
  const [hoveredBar, setHoveredBar] = useState<Candle | null>(null);
  const [isScrolledBack, setIsScrolledBack] = useState(false);
  const [showPairInfo, setShowPairInfo] = useState(false);
  const [mobileToolsOpen, setMobileToolsOpen] = useState(false);
  const [showQuickTfMenu, setShowQuickTfMenu] = useState(false);
  const [chartTypeMenuOpen, setChartTypeMenuOpen] = useState(false);
  const [crosshairMagnet, setCrosshairMagnet] = useState(true);
  const [drawingMenuOpen, setDrawingMenuOpen] = useState(false);
  const [activeDrawingTool, setActiveDrawingTool] = useState<DrawingToolType | null>(null);
  const [draftAnchors, setDraftAnchors] = useState<DrawingAnchor[]>([]);
  const [hoverScreenPoint, setHoverScreenPoint] = useState<ScreenPoint | null>(null);
  const [drawings, setDrawings] = useState<ChartDrawing[]>(() =>
    loadDrawingsForSymbol(selectedSymbol)
  );
  const drawingsCountRef = useRef(drawings.length);
  drawingsCountRef.current = drawings.length;
  const activeDrawingToolRef = useRef(activeDrawingTool);
  activeDrawingToolRef.current = activeDrawingTool;
  const [selectedDrawingId, setSelectedDrawingId] = useState<string | null>(null);
  const [, setDrawingsRangeTick] = useState(0);

  useEffect(() => {
    setDrawings(loadDrawingsForSymbol(selectedSymbol));
    setDraftAnchors([]);
    setSelectedDrawingId(null);
  }, [selectedSymbol]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDraftAnchors([]);
        setActiveDrawingTool(null);
        setDrawingMenuOpen(false);
        setShowQuickTfMenu(false);
        setChartTypeMenuOpen(false);
        setMobileToolsOpen(false);
        setShowPairInfo(false);
        setSelectedDrawingId(null);
      } else if (
        (event.key === 'Delete' || event.key === 'Backspace') &&
        selectedDrawingId
      ) {
        const tag = (event.target as HTMLElement | null)?.tagName;
        if (tag !== 'INPUT' && tag !== 'TEXTAREA') {
          setDrawings((prev) => {
            const next = prev.filter((item) => item.id !== selectedDrawingId);
            saveDrawingsForSymbol(selectedSymbol, next);
            return next;
          });
          setSelectedDrawingId(null);
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedDrawingId, selectedSymbol]);

  const currentAsset = ASSET_MAP[selectedSymbol];
  const currentPayout = payouts?.[selectedSymbol] ?? DEFAULT_ASSET_PAYOUTS[selectedSymbol] ?? 88;
  const isRealPair = isRealMarketSymbol(selectedSymbol);
  const isOtcPaused =
    isOtcSymbol(selectedSymbol) && otcControls?.[selectedSymbol]?.enabled === false;
  const isRealWeekendClosed = isRealPair && !forexMarketOpen;
  const tvSymbol = getTradingViewSymbol(selectedSymbol);
  const showOfficialTvWidget = isRealPair && chartViewMode === 'tradingview';
  const intervalSeconds = timeframe === '15s' ? 15 : timeframe === '5m' ? 300 : 60;

  const activeTradesForSymbol = useMemo(
    () => activeTrades.filter((t) => t.symbol === selectedSymbol),
    [activeTrades, selectedSymbol]
  );

  useEffect(() => {
    if (!isRealPair && chartViewMode === 'tradingview') {
      setChartViewMode('interactive');
    }
  }, [isRealPair, chartViewMode]);

  // Imperative 250ms clock & candle countdown text updater (zero React re-renders)
  useEffect(() => {
    const updateClockTexts = () => {
      const adjusted = Date.now() + clockOffsetRef.current;
      if (clockTextRef.current) {
        clockTextRef.current.textContent = formatTimeWithOffset(
          adjusted,
          timezoneOffsetRef.current,
          true
        );
      }
      if (candleTimerTextRef.current) {
        const lastBarTime =
          candlesRef.current.length > 0
            ? candlesRef.current[candlesRef.current.length - 1].time
            : null;
        const rem = getCandleRemainingSeconds(lastBarTime, intervalSeconds, adjusted);
        candleTimerTextRef.current.textContent = formatCandleCountdown(rem);
      }
    };
    updateClockTexts();
    const id = window.setInterval(updateClockTexts, 250);
    return () => clearInterval(id);
  }, [intervalSeconds, timezoneOffsetMinutes]);

  const syncSeriesFullData = useCallback(
    (series: ActiveChartSeries, style: ChartStyle, rawCandles: Candle[]) => {
      const map = new Map<number, Candle>();
      for (const c of rawCandles) {
        map.set(c.time, c);
      }
      rawCandleMapRef.current = map;

      if (style === 'area') {
        haCandlesRef.current = [];
        (series as ISeriesApi<'Area'>).setData(
          rawCandles.map((c) => ({
            time: c.time as UTCTimestamp,
            value: c.close,
          }))
        );
      } else if (style === 'heiken_ashi') {
        const ha = computeHeikenAshiCandles(rawCandles);
        haCandlesRef.current = ha;
        (series as ISeriesApi<'Candlestick'>).setData(
          ha.map((c) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
        );
      } else {
        haCandlesRef.current = [];
        (series as ISeriesApi<'Candlestick' | 'Bar'>).setData(
          rawCandles.map((c) => ({
            time: c.time as UTCTimestamp,
            open: c.open,
            high: c.high,
            low: c.low,
            close: c.close,
          }))
        );
      }
    },
    []
  );

  // Initialize TradingView Lightweight Chart once
  useEffect(() => {
    const container = chartContainerRef.current;
    if (!container) return;

    let lastIsMobile = container.clientWidth < 768;
    const initialZoom = parseSavedChartZoom(
      typeof window !== 'undefined' ? window.localStorage.getItem(CHART_ZOOM_STORAGE_KEY) : null,
      lastIsMobile
    );
    savedZoomRef.current = initialZoom;
    const initialPalette = getChartThemePalette(themeTemplate, gridOpacity);

    const chart = createChart(container, {
      layout: {
        background: { type: ColorType.Solid, color: 'transparent' },
        textColor: initialPalette.textColor,
        fontFamily: '"JetBrains Mono", monospace',
        fontSize: lastIsMobile ? 10.5 : 11,
        attributionLogo: false,
      },
      localization: {
        timeFormatter: (time: Time) =>
          formatChartAxisTimestamp(time, timezoneOffsetRef.current, true),
      },
      grid: {
        vertLines: { color: initialPalette.gridColor },
        horzLines: { color: initialPalette.gridColor },
      },
      crosshair: {
        mode: CrosshairMode.Normal,
        vertLine: {
          color: initialPalette.crosshairColor,
          labelBackgroundColor: initialPalette.crosshairLabelBg,
        },
        horzLine: {
          color: initialPalette.crosshairColor,
          labelBackgroundColor: initialPalette.crosshairLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: initialPalette.borderColor,
        scaleMargins: { top: 0.14, bottom: 0.14 },
        autoScale: true,
        minimumWidth: lastIsMobile ? 64 : 68,
      },
      timeScale: {
        borderColor: initialPalette.borderColor,
        timeVisible: true,
        secondsVisible: true,
        rightOffset: initialZoom.rightOffset,
        barSpacing: initialZoom.barSpacing,
        minBarSpacing: CHART_ZOOM_MIN_BAR_SPACING,
        maxBarSpacing: CHART_ZOOM_MAX_BAR_SPACING,
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => {
          const sec = typeof time === 'number' ? time : Number(time);
          if (!Number.isFinite(sec)) return '';
          if (tickMarkType === TickMarkType.TimeWithSeconds) {
            return formatTimeWithOffset(sec * 1000, timezoneOffsetRef.current, true);
          }
          if (tickMarkType === TickMarkType.Time) {
            return formatTimeWithOffset(sec * 1000, timezoneOffsetRef.current, false);
          }
          const shifted = new Date(sec * 1000 + timezoneOffsetRef.current * 60_000);
          return `${shifted.getUTCDate()}`;
        },
      },
      width: container.clientWidth,
      height: Math.max(container.clientHeight, 260),
    });

    chartApiRef.current = chart;

    const persistZoomState = (barSpacing: number, rightOffset: number) => {
      const mobileNow = (chartContainerRef.current?.clientWidth ?? 1024) < 768;
      const clampedSpacing = clampBarSpacing(barSpacing, mobileNow);
      const clampedOffset = clampRightOffset(rightOffset, mobileNow);
      savedZoomRef.current = {
        barSpacing: clampedSpacing,
        rightOffset: clampedOffset,
        hasSaved: true,
      };
      if (zoomPersistTimerRef.current !== null) {
        window.clearTimeout(zoomPersistTimerRef.current);
      }
      zoomPersistTimerRef.current = window.setTimeout(() => {
        zoomPersistTimerRef.current = null;
        try {
          window.localStorage.setItem(
            CHART_ZOOM_STORAGE_KEY,
            JSON.stringify({ barSpacing: clampedSpacing, rightOffset: clampedOffset })
          );
        } catch {
          // Ignore storage quota errors
        }
      }, 120);
    };

    const triggerRafSync = () => {
      if (syncOverlayRafRef.current !== null) return;
      syncOverlayRafRef.current = window.requestAnimationFrame(() => {
        syncOverlayRafRef.current = null;
        syncOverlayFnRef.current();
      });
    };

    const handleRangeChange = (logicalRange: { from: number; to: number } | null) => {
      const atLiveEdge = shouldAutoScrollToLiveCandle(
        logicalRange?.to,
        candlesRef.current.length
      );
      autoScrollRef.current = autoScrollEnabledRef.current && atLiveEdge;
      setIsScrolledBack((prev) => (prev === !atLiveEdge ? prev : !atLiveEdge));

      // Capture wheel/pinch zoom changes so reload preserves the user's exact zoom
      const tsOpts = chart.timeScale().options();
      const mobileNow = (chartContainerRef.current?.clientWidth ?? 1024) < 768;
      const nextSpacing = clampBarSpacing(tsOpts.barSpacing, mobileNow);
      const nextOffset = clampRightOffset(
        atLiveEdge && logicalRange && candlesRef.current.length > 0
          ? logicalRange.to - (candlesRef.current.length - 1)
          : tsOpts.rightOffset,
        mobileNow
      );
      if (
        Math.abs(nextSpacing - savedZoomRef.current.barSpacing) >= 0.05 ||
        Math.abs(nextOffset - savedZoomRef.current.rightOffset) >= 0.2
      ) {
        persistZoomState(nextSpacing, nextOffset);
      }

      // Always sync overlays on animation frame AFTER Lightweight Charts settles price auto-scale
      triggerRafSync();
      if (drawingsCountRef.current > 0 || activeDrawingToolRef.current !== null) {
        setDrawingsRangeTick((prev) => prev + 1);
      }
    };
    chart.timeScale().subscribeVisibleLogicalRangeChange(handleRangeChange);

    const handleCrosshairMove = (param: MouseEventParams<Time>) => {
      if (!param || !param.time) {
        setHoveredBar(null);
        return;
      }
      const timeSec = Number(param.time);
      const rawMatch = rawCandleMapRef.current.get(timeSec);
      if (rawMatch) {
        setHoveredBar(rawMatch);
        return;
      }
      const activeSeries = seriesRef.current;
      if (!activeSeries) {
        setHoveredBar(null);
        return;
      }
      const data = param.seriesData.get(activeSeries) as
        | { time: UTCTimestamp; open?: number; high?: number; low?: number; close?: number; value?: number }
        | undefined;
      if (data && typeof data.open === 'number') {
        setHoveredBar({
          time: Number(data.time),
          open: data.open,
          high: data.high ?? data.open,
          low: data.low ?? data.open,
          close: data.close ?? data.open,
        });
      } else {
        setHoveredBar(null);
      }
    };
    chart.subscribeCrosshairMove(handleCrosshairMove);

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const { width, height } = entry.contentRect;
        if (width > 0 && height > 0) {
          const isMobile = width < 768;
          if (isMobile !== lastIsMobile) {
            lastIsMobile = isMobile;
            const nextDefaults = getDefaultChartZoom(isMobile);
            chart.applyOptions({
              width,
              height,
              layout: { fontSize: isMobile ? 10.5 : 11 },
              rightPriceScale: {
                minimumWidth: isMobile ? 64 : 68,
              },
              ...(savedZoomRef.current.hasSaved
                ? {}
                : {
                    timeScale: {
                      rightOffset: nextDefaults.rightOffset,
                      barSpacing: nextDefaults.barSpacing,
                    },
                  }),
            });
          } else {
            chart.applyOptions({ width, height });
          }
          triggerRafSync();
          if (drawingsCountRef.current > 0 || activeDrawingToolRef.current !== null) {
            setDrawingsRangeTick((prev) => prev + 1);
          }
        }
      }
    });
    resizeObserver.observe(container);

    return () => {
      if (zoomPersistTimerRef.current !== null) {
        window.clearTimeout(zoomPersistTimerRef.current);
        zoomPersistTimerRef.current = null;
      }
      if (syncOverlayRafRef.current !== null) {
        window.cancelAnimationFrame(syncOverlayRafRef.current);
        syncOverlayRafRef.current = null;
      }
      chart.unsubscribeCrosshairMove(handleCrosshairMove);
      chart.timeScale().unsubscribeVisibleLogicalRangeChange(handleRangeChange);
      resizeObserver.disconnect();
      srLinesRef.current = [];
      chart.remove();
      chartApiRef.current = null;
      seriesRef.current = null;
    };
  }, []);

  // Create or swap primary chart series whenever chartStyle changes
  useEffect(() => {
    const chart = chartApiRef.current;
    if (!chart) return;

    const prevSeries = seriesRef.current;
    if (prevSeries) {
      for (const line of srLinesRef.current) {
        try {
          prevSeries.removePriceLine(line);
        } catch {
          // Ignore detached line
        }
      }
      srLinesRef.current = [];
      chart.removeSeries(prevSeries);
      seriesRef.current = null;
    }

    const asset = ASSET_MAP[selectedSymbol];
    const decimals = asset.decimals;
    const priceFormat = {
      type: 'price' as const,
      precision: decimals,
      minMove: Number(Math.pow(10, -decimals).toFixed(decimals)),
    };
    const palette = getChartThemePalette(themeTemplate, gridOpacity);
    const upColor = isRealPair ? '#089981' : '#00c853';
    const downColor = isRealPair ? '#f23645' : '#ff1744';

    let nextSeries: ActiveChartSeries;
    if (chartStyle === 'area') {
      nextSeries = chart.addSeries(AreaSeries, {
        lineColor: palette.areaLineColor,
        topColor: palette.areaTopColor,
        bottomColor: palette.areaBottomColor,
        lineWidth: 2,
        priceLineVisible: true,
        lastValueVisible: true,
        priceLineColor: 'rgba(226, 232, 240, 0.5)',
        priceLineStyle: LineStyle.Dashed,
        priceFormat,
      });
    } else if (chartStyle === 'bars') {
      nextSeries = chart.addSeries(BarSeries, {
        upColor,
        downColor,
        openVisible: true,
        thinBars: false,
        priceLineVisible: true,
        lastValueVisible: true,
        priceLineColor: 'rgba(226, 232, 240, 0.5)',
        priceLineStyle: LineStyle.Dashed,
        priceFormat,
      });
    } else {
      nextSeries = chart.addSeries(CandlestickSeries, {
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        borderVisible: true,
        wickUpColor: isRealPair ? '#089981' : 'rgba(0, 200, 83, 0.85)',
        wickDownColor: isRealPair ? '#f23645' : 'rgba(255, 23, 68, 0.85)',
        priceLineVisible: true,
        lastValueVisible: true,
        priceLineColor: 'rgba(226, 232, 240, 0.5)',
        priceLineStyle: LineStyle.Dashed,
        priceFormat,
      });
    }

    seriesRef.current = nextSeries;
    seriesKindRef.current = chartStyle;

    if (candlesRef.current.length > 0) {
      syncSeriesFullData(nextSeries, chartStyle, candlesRef.current);
    }

    setSeriesVersion((v) => v + 1);
    if (syncOverlayRafRef.current !== null) {
      window.cancelAnimationFrame(syncOverlayRafRef.current);
    }
    syncOverlayRafRef.current = window.requestAnimationFrame(() => {
      syncOverlayRafRef.current = null;
      syncOverlayFnRef.current();
    });
  }, [chartStyle]);

  useEffect(() => {
    chartApiRef.current?.applyOptions({
      crosshair: {
        mode: crosshairMagnet ? CrosshairMode.Normal : CrosshairMode.Hidden,
      },
    });
  }, [crosshairMagnet]);

  useEffect(() => {
    autoScrollEnabledRef.current = autoScrolling;
    if (autoScrolling && !isScrolledBack) {
      autoScrollRef.current = true;
      chartApiRef.current?.timeScale().scrollToRealTime();
    } else if (!autoScrolling) {
      autoScrollRef.current = false;
    }
  }, [autoScrolling, isScrolledBack]);

  useEffect(() => {
    const chart = chartApiRef.current;
    if (!chart) return;
    chart.applyOptions({
      localization: {
        timeFormatter: (time: Time) =>
          formatChartAxisTimestamp(time, timezoneOffsetMinutes, true),
      },
      timeScale: {
        secondsVisible: timeframe === '15s',
        tickMarkFormatter: (time: Time, tickMarkType: TickMarkType) => {
          const sec = typeof time === 'number' ? time : Number(time);
          if (!Number.isFinite(sec)) return '';
          if (tickMarkType === TickMarkType.TimeWithSeconds) {
            return formatTimeWithOffset(sec * 1000, timezoneOffsetMinutes, true);
          }
          if (tickMarkType === TickMarkType.Time) {
            return formatTimeWithOffset(sec * 1000, timezoneOffsetMinutes, false);
          }
          const shifted = new Date(sec * 1000 + timezoneOffsetMinutes * 60_000);
          return `${shifted.getUTCDate()}`;
        },
      },
    });
  }, [timezoneOffsetMinutes, timeframe]);

  const handleResetView = useCallback(() => {
    const chart = chartApiRef.current;
    const loaded = candlesRef.current;
    if (!chart || loaded.length === 0) return;
    autoScrollRef.current = autoScrollEnabledRef.current;
    setIsScrolledBack(false);
    const isMobile = (chartContainerRef.current?.clientWidth ?? 1024) < 768;
    const defaults = getDefaultChartZoom(isMobile);
    savedZoomRef.current = { ...defaults, hasSaved: false };
    try {
      window.localStorage.removeItem(CHART_ZOOM_STORAGE_KEY);
    } catch {
      // Ignore storage errors
    }
    chart.applyOptions({
      timeScale: {
        barSpacing: defaults.barSpacing,
        rightOffset: defaults.rightOffset,
      },
    });
    chart.timeScale().scrollToRealTime();
    if (syncOverlayRafRef.current !== null) {
      window.cancelAnimationFrame(syncOverlayRafRef.current);
    }
    syncOverlayRafRef.current = window.requestAnimationFrame(() => {
      syncOverlayRafRef.current = null;
      syncOverlayFnRef.current();
    });
  }, []);

  const handleZoomStep = useCallback((direction: 'in' | 'out') => {
    const chart = chartApiRef.current;
    if (!chart) return;
    const isMobile = (chartContainerRef.current?.clientWidth ?? 1024) < 768;
    const currentSpacing =
      chart.timeScale().options().barSpacing ?? savedZoomRef.current.barSpacing;
    const nextSpacing = computeZoomStepSpacing(currentSpacing, direction, isMobile);
    const currentOffset = clampRightOffset(
      chart.timeScale().options().rightOffset ?? savedZoomRef.current.rightOffset,
      isMobile
    );
    savedZoomRef.current = {
      barSpacing: nextSpacing,
      rightOffset: currentOffset,
      hasSaved: true,
    };
    try {
      window.localStorage.setItem(
        CHART_ZOOM_STORAGE_KEY,
        JSON.stringify({ barSpacing: nextSpacing, rightOffset: currentOffset })
      );
    } catch {
      // Ignore storage errors
    }
    chart.applyOptions({
      timeScale: {
        barSpacing: nextSpacing,
      },
    });
    if (syncOverlayRafRef.current !== null) {
      window.cancelAnimationFrame(syncOverlayRafRef.current);
    }
    syncOverlayRafRef.current = window.requestAnimationFrame(() => {
      syncOverlayRafRef.current = null;
      syncOverlayFnRef.current();
    });
    if (drawingsCountRef.current > 0 || activeDrawingToolRef.current !== null) {
      setDrawingsRangeTick((prev) => prev + 1);
    }
  }, []);

  // Sync theme palette, grid opacity, and candle colors across all 4 chart styles
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartApiRef.current;
    if (!series || !chart) return;

    const palette = getChartThemePalette(themeTemplate, gridOpacity);
    const upColor = isRealPair ? '#089981' : '#00c853';
    const downColor = isRealPair ? '#f23645' : '#ff1744';

    chart.applyOptions({
      layout: {
        textColor: palette.textColor,
      },
      grid: {
        vertLines: { color: palette.gridColor },
        horzLines: { color: palette.gridColor },
      },
      crosshair: {
        vertLine: {
          color: palette.crosshairColor,
          labelBackgroundColor: palette.crosshairLabelBg,
        },
        horzLine: {
          color: palette.crosshairColor,
          labelBackgroundColor: palette.crosshairLabelBg,
        },
      },
      rightPriceScale: {
        borderColor: palette.borderColor,
      },
      timeScale: {
        borderColor: palette.borderColor,
      },
    });

    if (seriesKindRef.current === 'area') {
      (series as ISeriesApi<'Area'>).applyOptions({
        lineColor: palette.areaLineColor,
        topColor: palette.areaTopColor,
        bottomColor: palette.areaBottomColor,
        priceLineColor: palette.guideLineColor,
      });
    } else if (seriesKindRef.current === 'bars') {
      (series as ISeriesApi<'Bar'>).applyOptions({
        upColor,
        downColor,
        priceLineColor: palette.guideLineColor,
      });
    } else {
      (series as ISeriesApi<'Candlestick'>).applyOptions({
        upColor,
        downColor,
        borderUpColor: upColor,
        borderDownColor: downColor,
        wickUpColor: isRealPair ? '#089981' : 'rgba(0, 200, 83, 0.85)',
        wickDownColor: isRealPair ? '#f23645' : 'rgba(255, 23, 68, 0.85)',
        priceLineColor: palette.guideLineColor,
      });
    }
  }, [isRealPair, themeTemplate, gridOpacity, seriesVersion]);

  // Load historical candles (Real FX or OTC) and connect real-time SSE stream
  useEffect(() => {
    const series = seriesRef.current;
    const chart = chartApiRef.current;
    if (!series || !chart) return;

    const asset = ASSET_MAP[selectedSymbol];
    const decimals = asset.decimals;
    series.applyOptions({
      priceFormat: {
        type: 'price',
        precision: decimals,
        minMove: Number(Math.pow(10, -decimals).toFixed(decimals)),
      },
    });
    chart.applyOptions({
      timeScale: {
        secondsVisible: timeframe === '15s',
      },
    });

    let cancelled = false;
    let eventSource: EventSource | null = null;
    let fallbackTimerId: number | null = null;
    let usedClientFallback = false;

    const pushLiveBarToSeries = (bar: Candle) => {
      if (cancelled || !seriesRef.current) return;
      const prevCandles = candlesRef.current;
      const prevLastTime =
        prevCandles.length > 0 ? prevCandles[prevCandles.length - 1].time : 0;
      if (bar.time < prevLastTime) {
        return;
      }
      const nextCandles = mergeCandleBar(prevCandles, bar, {
        enforceContinuousOpen: isOtcSymbol(selectedSymbol),
      });
      const mergedBar = nextCandles[nextCandles.length - 1];
      if (!mergedBar) return;

      const isNewCandle = nextCandles.length > prevCandles.length;
      candlesRef.current = nextCandles;
      rawCandleMapRef.current.set(mergedBar.time, mergedBar);

      const activeSeries = seriesRef.current;
      const activeKind = seriesKindRef.current;
      if (activeKind === 'area') {
        (activeSeries as ISeriesApi<'Area'>).update({
          time: mergedBar.time as UTCTimestamp,
          value: mergedBar.close,
        });
      } else if (activeKind === 'heiken_ashi') {
        const prevHa = isNewCandle
          ? haCandlesRef.current[haCandlesRef.current.length - 1] ?? null
          : haCandlesRef.current.length > 1
            ? haCandlesRef.current[haCandlesRef.current.length - 2]
            : null;
        const haBar = computeNextHeikenAshiBar(mergedBar, prevHa);
        if (isNewCandle || haCandlesRef.current.length === 0) {
          haCandlesRef.current = [...haCandlesRef.current, haBar];
        } else {
          const updatedHa = haCandlesRef.current.slice();
          updatedHa[updatedHa.length - 1] = haBar;
          haCandlesRef.current = updatedHa;
        }
        (activeSeries as ISeriesApi<'Candlestick'>).update({
          time: haBar.time as UTCTimestamp,
          open: haBar.open,
          high: haBar.high,
          low: haBar.low,
          close: haBar.close,
        });
      } else {
        (activeSeries as ISeriesApi<'Candlestick' | 'Bar'>).update({
          time: mergedBar.time as UTCTimestamp,
          open: mergedBar.open,
          high: mergedBar.high,
          low: mergedBar.low,
          close: mergedBar.close,
        });
      }

      if (isNewCandle) {
        setCandleCount(nextCandles.length);
        if (autoScrollEnabledRef.current && autoScrollRef.current) {
          chartApiRef.current?.timeScale().scrollToRealTime();
        }
      }

      setLatestBar(mergedBar);
      onLivePriceRef.current(selectedSymbol, mergedBar.close);
      // Synchronize entry overlays in the exact same animation frame as the series update
      if (syncOverlayRafRef.current === null) {
        syncOverlayRafRef.current = window.requestAnimationFrame(() => {
          syncOverlayRafRef.current = null;
          syncOverlayFnRef.current();
        });
      }
    };

    const applyLoadedCandles = (loaded: Candle[]) => {
      if (cancelled || !seriesRef.current) return;
      candlesRef.current = loaded;
      syncSeriesFullData(seriesRef.current, seriesKindRef.current, loaded);

      const isMobile = (chartContainerRef.current?.clientWidth ?? 1024) < 768;
      const zoomState = parseSavedChartZoom(
        typeof window !== 'undefined' ? window.localStorage.getItem(CHART_ZOOM_STORAGE_KEY) : null,
        isMobile
      );
      savedZoomRef.current = zoomState;
      if (loaded.length >= 10) {
        chartApiRef.current?.timeScale().applyOptions({
          barSpacing: zoomState.barSpacing,
          rightOffset: zoomState.rightOffset,
        });
        chartApiRef.current?.timeScale().scrollToRealTime();
      } else {
        chartApiRef.current?.timeScale().fitContent();
      }
      autoScrollRef.current = autoScrollEnabledRef.current;
      setIsScrolledBack(false);
      setCandleCount(loaded.length);

      if (loaded.length > 0) {
        const last = loaded[loaded.length - 1];
        setLatestBar(last);
        onLivePriceRef.current(selectedSymbol, last.close);
      }
      window.requestAnimationFrame(() => syncOverlayFnRef.current());
    };

    async function loadInitialCandles() {
      setIsLoading(true);
      setHoveredBar(null);
      try {
        const res = await fetch(
          resolveApiUrl(`/api/market/klines?symbol=${selectedSymbol}&interval=${timeframe}`)
        );
        const parsed = await parseApiResponse<{
          candles?: Candle[];
          source?: 'otc' | 'live_fx';
        }>(res, 'Failed to load candles');
        if (cancelled || !seriesRef.current) return;

        if (parsed.ok && parsed.data && Array.isArray(parsed.data.candles) && parsed.data.candles.length > 0) {
          applyLoadedCandles(parsed.data.candles);
          return;
        }
        usedClientFallback = true;
        applyLoadedCandles(buildClientFallbackCandles(selectedSymbol, timeframe, 140));
      } catch {
        if (!cancelled && seriesRef.current) {
          usedClientFallback = true;
          applyLoadedCandles(buildClientFallbackCandles(selectedSymbol, timeframe, 140));
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }

    function startClientFallbackStream() {
      if (fallbackTimerId !== null || cancelled) return;
      const fallbackEngine = new SmoothOTCEngine();

      fallbackTimerId = window.setInterval(() => {
        if (cancelled || !seriesRef.current) return;
        const currentList = candlesRef.current;
        const prevBar = currentList[currentList.length - 1];
        if (!prevBar) return;

        const nextBar = stepClientFallbackCandle({
          engine: fallbackEngine,
          symbol: selectedSymbol,
          timeframe,
          prevBar,
          nowMs: Date.now(),
        });
        pushLiveBarToSeries(nextBar);
      }, 800);
    }

    function connectSseStream() {
      if (usedClientFallback) {
        startClientFallbackStream();
        return;
      }
      const streamUrl = resolveApiUrl(`/api/market/stream?symbol=${selectedSymbol}&interval=${timeframe}`);
      let receivedStreamMessage = false;
      try {
        eventSource = new EventSource(streamUrl);
        eventSource.onmessage = (event) => {
          if (cancelled || !seriesRef.current) return;
          try {
            const payload = JSON.parse(event.data as string) as {
              symbol?: AssetSymbol;
              bar?: Candle;
            };
            if (payload.symbol === selectedSymbol && payload.bar) {
              receivedStreamMessage = true;
              pushLiveBarToSeries(payload.bar);
            }
          } catch {
            // Ignore malformed SSE frame
          }
        };
        eventSource.onerror = () => {
          if (!receivedStreamMessage && eventSource?.readyState === EventSource.CLOSED) {
            eventSource.close();
            eventSource = null;
            startClientFallbackStream();
          }
        };
      } catch {
        startClientFallbackStream();
      }
    }

    void loadInitialCandles().then(() => {
      if (cancelled) return;
      connectSseStream();
    });

    return () => {
      cancelled = true;
      if (eventSource) {
        eventSource.close();
      }
      if (fallbackTimerId !== null) {
        window.clearInterval(fallbackTimerId);
      }
    };
  }, [selectedSymbol, timeframe, syncSeriesFullData]);

  // Subtle Support & Resistance price lines detected from recent swing highs/lows
  useEffect(() => {
    const series = seriesRef.current;
    if (!series) return;

    for (const existing of srLinesRef.current) {
      series.removePriceLine(existing);
    }
    srLinesRef.current = [];

    if (!showSupportResistance || isLoading || candlesRef.current.length < 10) {
      return;
    }

    const { support, resistance } = detectSupportResistanceLevels(candlesRef.current, 50, 2);
    const created: IPriceLine[] = [];

    for (const level of resistance) {
      created.push(
        series.createPriceLine({
          price: level,
          color: 'rgba(255, 23, 68, 0.22)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
          title: '',
        })
      );
    }

    for (const level of support) {
      created.push(
        series.createPriceLine({
          price: level,
          color: 'rgba(0, 200, 83, 0.22)',
          lineWidth: 1,
          lineStyle: LineStyle.Dashed,
          axisLabelVisible: false,
          title: '',
        })
      );
    }

    srLinesRef.current = created;
  }, [showSupportResistance, isLoading, selectedSymbol, timeframe, candleCount, seriesVersion]);

  const livePrice = quotes[selectedSymbol]?.price ?? latestBar?.close ?? 0;

  // Imperatively compute and apply exact canvas coordinates with ZERO React re-renders
  const syncOverlayImperatively = useCallback(() => {
    const container = chartContainerRef.current;
    const chart = chartApiRef.current;
    const series = seriesRef.current;
    if (!container || !chart || !series) return;

    const width = container.clientWidth;
    const height = container.clientHeight;
    if (width <= 0 || height <= 0) return;

    if (overlaySvgRef.current) {
      if (overlaySvgRef.current.getAttribute('width') !== String(width)) {
        overlaySvgRef.current.setAttribute('width', String(width));
      }
      if (overlaySvgRef.current.getAttribute('height') !== String(height)) {
        overlaySvgRef.current.setAttribute('height', String(height));
      }
    }

    const candles = candlesRef.current;
    const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;

    const rawLatestX = lastBar
      ? chart.timeScale().timeToCoordinate(lastBar.time as UTCTimestamp)
      : null;

    const isMobile = width < 768;
    const barSpacing = clampBarSpacing(
      chart.timeScale().options().barSpacing ?? savedZoomRef.current.barSpacing,
      isMobile
    );

    const latestBarX = typeof rawLatestX === 'number' ? rawLatestX : null;
    const rawLivePriceY = livePrice > 0 ? series.priceToCoordinate(livePrice) : null;
    const livePriceY = typeof rawLivePriceY === 'number' ? rawLivePriceY : null;

    const plotRightLimit = Math.max(80, width - 70);
    const plotBottomLimitLocal = Math.max(80, height - 26);

    geometryRef.current = {
      width,
      height,
      latestBarX,
      barSpacing,
    };

    const snapHalf = (v: number) => Math.round(v * 2) / 2;

    // 1. Candle Timer Pill & Vertical Live Candle Guide Line
    const showTimer =
      !isLoading &&
      latestBarX !== null &&
      livePriceY !== null &&
      latestBarX >= 12 &&
      latestBarX <= plotRightLimit;

    if (candleGuideLineRef.current) {
      if (showTimer && latestBarX !== null) {
        const sx = snapHalf(latestBarX);
        candleGuideLineRef.current.style.display = '';
        candleGuideLineRef.current.setAttribute('x1', String(sx));
        candleGuideLineRef.current.setAttribute('x2', String(sx));
        candleGuideLineRef.current.setAttribute('y2', String(plotBottomLimitLocal));
      } else {
        candleGuideLineRef.current.style.display = 'none';
      }
    }

    const collisionBoxes: OverlayBox[] = [];

    if (candleTimerBoxRef.current) {
      if (showTimer && latestBarX !== null && livePriceY !== null) {
        const pos = computeCandleTimerCoordinates({
          latestBarX,
          livePriceY,
          plotRightLimit,
          height,
          barSpacing,
        });
        const tx = Math.round(pos.x);
        const ty = Math.round(pos.y);
        candleTimerBoxRef.current.style.display = '';
        candleTimerBoxRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0) translateY(-50%)`;
        collisionBoxes.push({
          left: tx - 4,
          right: tx + 52,
          top: ty - 14,
          bottom: ty + 14,
        });
      } else {
        candleTimerBoxRef.current.style.display = 'none';
      }
    }

    // 2. Active Trade Entry Pills, Dots & Horizontal Lines (exact pixel lock to canvas)
    interface ComputedTradeEntry {
      trade: ActiveTrade;
      entryX: number;
      entryY: number;
      endX: number;
      pillWidth: number;
      badgeRightX: number;
      badgeLeftX: number;
      badgeY: number;
      visible: boolean;
    }

    const timeToCoord = (timeSec: number): number | null => {
      const coord = chart.timeScale().timeToCoordinate(timeSec as UTCTimestamp);
      return typeof coord === 'number' && Number.isFinite(coord) ? coord : null;
    };

    const computedEntries: ComputedTradeEntry[] = [];
    if (lastBar) {
      for (const trade of activeTradesForSymbol) {
        const rawEntryY = series.priceToCoordinate(trade.entryPrice);
        if (typeof rawEntryY !== 'number' || !Number.isFinite(rawEntryY)) continue;

        const entryBarSec = computeCandleAnchorBarTime(trade.openedAt, intervalSeconds);
        const resolvedEntryX = resolveTimeCoordinateStable({
          targetSec: entryBarSec,
          exactBarX: timeToCoord(entryBarSec),
          candles,
          latestBarSec: lastBar.time,
          latestBarX,
          barSpacing,
          intervalSeconds,
          timeToCoord,
        });
        const entryX =
          resolvedEntryX !== null ? resolvedEntryX : Math.max(90, plotRightLimit * 0.52);

        const resolvedEndX = resolveTimeCoordinateStable({
          targetSec: trade.expiresAt / 1000,
          exactBarX: null,
          candles,
          latestBarSec: lastBar.time,
          latestBarX,
          barSpacing,
          intervalSeconds,
          timeToCoord,
        });
        const endX =
          resolvedEndX !== null ? resolvedEndX : entryX + Math.max(44, barSpacing * 4);

        const pillLabel = formatEntryPillAmount(trade.amount);
        const pillWidth = estimateEntryPillWidth(pillLabel);
        const badgeRightInitial = entryX - 10;
        const badgeLeftInitial = badgeRightInitial - pillWidth;
        const clampedEndX = Math.min(plotRightLimit - 6, Math.max(entryX + 18, endX));
        const inVerticalBounds = rawEntryY >= -12 && rawEntryY <= plotBottomLimitLocal + 12;
        const inHorizontalBounds =
          clampedEndX >= 6 && Math.min(entryX, badgeLeftInitial) <= plotRightLimit + 18;

        computedEntries.push({
          trade,
          entryX,
          entryY: rawEntryY,
          endX: clampedEndX,
          pillWidth,
          badgeRightX: badgeRightInitial,
          badgeLeftX: badgeLeftInitial,
          badgeY: rawEntryY,
          visible: inVerticalBounds && inHorizontalBounds,
        });
      }

      if (computedEntries.length > 0) {
        const laidOut = layoutHorizontalEntryPills(
          computedEntries.map((p) => ({
            id: p.trade.id,
            entryX: p.entryX,
            entryY: p.entryY,
            openedAt: p.trade.openedAt,
            widthPx: p.pillWidth,
          })),
          {
            minLeftPx: width < 520 ? 10 : 54,
            minY: 18,
            maxY: Math.max(48, plotBottomLimitLocal - 16),
            clusterThresholdPx: 24,
            horizontalGapPx: 4,
            rowStepPx: 26,
            anchorOffsetPx: 10,
          }
        );

        for (let i = 0; i < computedEntries.length; i += 1) {
          computedEntries[i].badgeRightX = laidOut[i].badgeRightX;
          computedEntries[i].badgeLeftX = laidOut[i].badgeLeftX;
          computedEntries[i].badgeY = laidOut[i].badgeY;
        }
      }
    }

    const computedById = new Map(computedEntries.map((item) => [item.trade.id, item]));
    let maxEndX: number | null = null;

    for (const trade of activeTradesForSymbol) {
      const refs = tradeDomRefsMap.current.get(trade.id);
      const item = computedById.get(trade.id);
      if (!refs) continue;

      if (!item || !item.visible) {
        if (refs.preLine) refs.preLine.style.display = 'none';
        if (refs.vLine) refs.vLine.style.display = 'none';
        if (refs.mainLine) refs.mainLine.style.display = 'none';
        if (refs.pill) refs.pill.style.display = 'none';
        if (refs.dotStart) refs.dotStart.style.display = 'none';
        if (refs.dotEnd) refs.dotEnd.style.display = 'none';
        continue;
      }

      if (maxEndX === null || item.endX > maxEndX) {
        maxEndX = item.endX;
      }

      const rxEntry = Math.round(item.entryX);
      const ryEntry = Math.round(item.entryY);
      const rxEnd = Math.round(item.endX);
      const rxBadgeRight = Math.round(item.badgeRightX);
      const rxBadgeLeft = Math.round(item.badgeLeftX);
      const ryBadge = Math.round(item.badgeY);

      if (refs.preLine) {
        refs.preLine.style.display = '';
        refs.preLine.setAttribute('x1', String(rxBadgeLeft));
        refs.preLine.setAttribute('x2', String(rxEntry));
        refs.preLine.setAttribute('y1', String(ryBadge));
        refs.preLine.setAttribute('y2', String(ryBadge));
      }
      if (refs.vLine) {
        if (Math.abs(ryBadge - ryEntry) > 1) {
          refs.vLine.style.display = '';
          refs.vLine.setAttribute('x1', String(rxEntry));
          refs.vLine.setAttribute('x2', String(rxEntry));
          refs.vLine.setAttribute('y1', String(ryBadge));
          refs.vLine.setAttribute('y2', String(ryEntry));
        } else {
          refs.vLine.style.display = 'none';
        }
      }
      if (refs.mainLine) {
        refs.mainLine.style.display = '';
        refs.mainLine.setAttribute('x1', String(rxEntry));
        refs.mainLine.setAttribute('x2', String(rxEnd));
        refs.mainLine.setAttribute('y1', String(ryEntry));
        refs.mainLine.setAttribute('y2', String(ryEntry));
      }
      if (refs.pill) {
        refs.pill.style.display = '';
        refs.pill.style.transform = `translate3d(${rxBadgeRight}px, ${ryBadge}px, 0) translate(-100%, -50%)`;
      }
      if (refs.dotStart) {
        refs.dotStart.style.display = item.entryX >= 4 && item.entryX <= plotRightLimit ? '' : 'none';
        refs.dotStart.style.transform = `translate3d(${rxEntry}px, ${ryEntry}px, 0) translate(-50%, -50%)`;
      }
      if (refs.dotEnd) {
        refs.dotEnd.style.display = item.endX >= 4 && item.endX <= plotRightLimit ? '' : 'none';
        refs.dotEnd.style.transform = `translate3d(${rxEnd}px, ${ryEntry}px, 0) translate(-50%, -50%)`;
      }

      // Register bounding boxes to keep Swing High / Low tags collision-free
      collisionBoxes.push({
        left: item.badgeLeftX - 6,
        right: item.endX + 10,
        top: Math.min(item.badgeY, item.entryY) - 16,
        bottom: Math.max(item.badgeY, item.entryY) + 16,
      });
    }

    // 3. End-of-trade dashed line + Top Beginning/End markers
    if (endGuideLineRef.current) {
      if (maxEndX !== null) {
        const sx = snapHalf(maxEndX);
        endGuideLineRef.current.style.display = '';
        endGuideLineRef.current.setAttribute('x1', String(sx));
        endGuideLineRef.current.setAttribute('x2', String(sx));
        endGuideLineRef.current.setAttribute('y2', String(plotBottomLimitLocal));
      } else {
        endGuideLineRef.current.style.display = 'none';
      }
    }

    const isCompact = width < 560;
    const endLeft =
      maxEndX !== null
        ? Math.min(
            plotRightLimit - (isCompact ? 42 : 76),
            Math.max(isCompact ? 115 : 140, maxEndX + 4)
          )
        : null;
    const beginRightAnchor =
      latestBarX !== null
        ? Math.min(
            latestBarX - 4,
            endLeft !== null ? endLeft - 8 : plotRightLimit - 48
          )
        : null;

    if (beginLabelRef.current) {
      if (
        computedEntries.length > 0 &&
        beginRightAnchor !== null &&
        beginRightAnchor > (isCompact ? 155 : 140)
      ) {
        beginLabelRef.current.style.display = '';
        beginLabelRef.current.style.transform = `translate3d(${Math.round(beginRightAnchor)}px, 0, 0) translateX(-100%)`;
        beginLabelRef.current.textContent = isCompact ? 'Entry ▸' : 'Beginning of trade ▸';
      } else {
        beginLabelRef.current.style.display = 'none';
      }
    }

    if (endLabelRef.current) {
      if (endLeft !== null) {
        endLabelRef.current.style.display = '';
        endLabelRef.current.style.transform = `translate3d(${Math.round(endLeft)}px, 0, 0)`;
        endLabelRef.current.textContent = isCompact ? '◂ End' : '◂ End of trade';
      } else {
        endLabelRef.current.style.display = 'none';
      }
    }

    // 4. Swing High & Swing Low Extreme Pills (auto-hidden if overlapping active trade overlays)
    const logicalRange = chart.timeScale().getVisibleLogicalRange();
    let showSwingHigh = false;
    let showSwingLow = false;

    if (!isLoading && logicalRange && candles.length >= 6) {
      const extremes = findVisibleSwingExtremes(candles, logicalRange.from, logicalRange.to);
      if (extremes.high) {
        const hx = chart.timeScale().timeToCoordinate(extremes.high.time as UTCTimestamp);
        const hy = series.priceToCoordinate(extremes.high.price);
        if (typeof hx === 'number' && typeof hy === 'number' && hx >= 56 && hx <= plotRightLimit - 34) {
          const minYForTopLeftHud = hx < 220 ? 84 : 22;
          const clampedY = Math.max(minYForTopLeftHud, Math.min(height - 70, hy - 14));
          if (!doesPointOverlapBoxes(hx, clampedY, 32, 12, collisionBoxes, 4)) {
            showSwingHigh = true;
            if (swingHighBoxRef.current) {
              swingHighBoxRef.current.style.display = '';
              swingHighBoxRef.current.style.transform = `translate3d(${Math.round(hx)}px, ${Math.round(clampedY)}px, 0) translate(-50%, -50%)`;
            }
            if (swingHighTextRef.current) {
              swingHighTextRef.current.textContent = formatAssetPrice(
                extremes.high.price,
                selectedSymbol
              );
            }
          }
        }
      }

      if (extremes.low) {
        const lx = chart.timeScale().timeToCoordinate(extremes.low.time as UTCTimestamp);
        const ly = series.priceToCoordinate(extremes.low.price);
        if (
          typeof lx === 'number' &&
          typeof ly === 'number' &&
          lx >= (isCompact ? 56 : 135) &&
          lx <= plotRightLimit - 34
        ) {
          const maxYForBottom = isCompact ? height - 30 : lx < 250 ? height - 126 : height - 34;
          const clampedY = Math.max(40, Math.min(maxYForBottom, ly + 14));
          if (!doesPointOverlapBoxes(lx, clampedY, 32, 12, collisionBoxes, 4)) {
            showSwingLow = true;
            if (swingLowBoxRef.current) {
              swingLowBoxRef.current.style.display = '';
              swingLowBoxRef.current.style.transform = `translate3d(${Math.round(lx)}px, ${Math.round(clampedY)}px, 0) translate(-50%, -50%)`;
            }
            if (swingLowTextRef.current) {
              swingLowTextRef.current.textContent = formatAssetPrice(
                extremes.low.price,
                selectedSymbol
              );
            }
          }
        }
      }
    }

    if (swingHighBoxRef.current && !showSwingHigh) {
      swingHighBoxRef.current.style.display = 'none';
    }
    if (swingLowBoxRef.current && !showSwingLow) {
      swingLowBoxRef.current.style.display = 'none';
    }
  }, [activeTradesForSymbol, intervalSeconds, isLoading, livePrice, selectedSymbol]);

  syncOverlayFnRef.current = syncOverlayImperatively;

  useEffect(() => {
    syncOverlayImperatively();
  }, [syncOverlayImperatively, latestBar, seriesVersion]);

  const clockZoneLabel = formatUtcOffsetTag(timezoneOffsetMinutes);
  const displayBar = hoveredBar ?? latestBar;

  const plotRightLimit = Math.max(80, geometryRef.current.width - 70);
  const plotBottomLimit = Math.max(80, geometryRef.current.height - 26);

  const screenToAnchor = useCallback(
    (point: ScreenPoint): DrawingAnchor | null => {
      const chart = chartApiRef.current;
      const series = seriesRef.current;
      if (!chart || !series) return null;

      const price = series.coordinateToPrice(point.y);
      if (price === null || !Number.isFinite(price)) return null;

      const rawTime = chart.timeScale().coordinateToTime(point.x);
      let timeSec =
        rawTime !== null && rawTime !== undefined && Number.isFinite(Number(rawTime))
          ? Number(rawTime)
          : null;

      if (timeSec === null) {
        const candles = candlesRef.current;
        const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;
        const geom = geometryRef.current;
        if (lastBar && geom.latestBarX !== null && geom.barSpacing > 0) {
          const deltaBars = (point.x - geom.latestBarX) / geom.barSpacing;
          timeSec = Math.round(lastBar.time + deltaBars * intervalSeconds);
        } else {
          timeSec = Math.floor((Date.now() + clockOffsetRef.current) / 1000);
        }
      }

      return {
        timeSec,
        price: Number(price),
      };
    },
    [intervalSeconds]
  );

  const anchorToScreen = useCallback(
    (anchor: DrawingAnchor): ScreenPoint | null => {
      const chart = chartApiRef.current;
      const series = seriesRef.current;
      if (!chart || !series) return null;

      const y = series.priceToCoordinate(anchor.price);
      if (typeof y !== 'number' || !Number.isFinite(y)) return null;

      const directX = chart.timeScale().timeToCoordinate(anchor.timeSec as UTCTimestamp);
      let x: number | null =
        typeof directX === 'number' && Number.isFinite(directX) ? directX : null;

      if (x === null) {
        const candles = candlesRef.current;
        const lastBar = candles.length > 0 ? candles[candles.length - 1] : null;
        const geom = geometryRef.current;
        if (lastBar && geom.latestBarX !== null && geom.barSpacing > 0) {
          x = computeFutureTimeCoordinate({
            targetSec: anchor.timeSec,
            latestBarSec: lastBar.time,
            latestBarX: geom.latestBarX,
            barSpacing: geom.barSpacing,
            intervalSeconds,
          });
        }
      }

      if (x === null || !Number.isFinite(x)) return null;
      return { x, y };
    },
    [intervalSeconds]
  );

  const handleSelectDrawingTool = useCallback((tool: DrawingToolType) => {
    setActiveDrawingTool(tool);
    setDraftAnchors([]);
    setHoverScreenPoint(null);
    setDrawingMenuOpen(false);
    setMobileToolsOpen(false);
    setSelectedDrawingId(null);
    setShowQuickTfMenu(false);
  }, []);

  const handleDeleteDrawing = useCallback(
    (id: string) => {
      setDrawings((prev) => {
        const next = prev.filter((item) => item.id !== id);
        saveDrawingsForSymbol(selectedSymbol, next);
        return next;
      });
      setSelectedDrawingId((prev) => (prev === id ? null : prev));
    },
    [selectedSymbol]
  );

  const handleClearDrawings = useCallback(() => {
    setDrawings([]);
    saveDrawingsForSymbol(selectedSymbol, []);
    setDraftAnchors([]);
    setSelectedDrawingId(null);
  }, [selectedSymbol]);

  const handleCapturePointerMove = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    setHoverScreenPoint({
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }, []);

  const handleCaptureClick = useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (!activeDrawingTool) return;
      const rect = event.currentTarget.getBoundingClientRect();
      const pt: ScreenPoint = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      const anchor = screenToAnchor(pt);
      if (!anchor) return;

      const toolDef = DRAWING_TOOL_MAP[activeDrawingTool];
      const nextAnchors = [...draftAnchors, anchor];

      if (nextAnchors.length >= toolDef.requiredPoints) {
        const newDrawing: ChartDrawing = {
          id: `drw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          type: activeDrawingTool,
          points: nextAnchors.slice(0, toolDef.requiredPoints),
          color: toolDef.defaultColor,
          createdAt: Date.now(),
        };
        setDrawings((prev) => {
          const next = [...prev, newDrawing];
          saveDrawingsForSymbol(selectedSymbol, next);
          return next;
        });
        setDraftAnchors([]);
        setHoverScreenPoint(null);
        setActiveDrawingTool(null);
        setSelectedDrawingId(newDrawing.id);
      } else {
        setDraftAnchors(nextAnchors);
      }
    },
    [activeDrawingTool, draftAnchors, screenToAnchor, selectedSymbol]
  );

  const renderDrawingShape = (
    key: string,
    type: DrawingToolType,
    pts: ScreenPoint[],
    anchors: DrawingAnchor[],
    color: string,
    options: { isPreview?: boolean; isSelected?: boolean; onSelect?: () => void }
  ) => {
    if (pts.length === 0) return null;
    const p0 = pts[0];
    const p1 = pts[1];
    const p2 = pts[2];
    const strokeWidth = options.isSelected ? 2.2 : 1.65;
    const dashArray = options.isPreview ? '5 4' : undefined;
    const pointerClass = options.isPreview
      ? 'pointer-events-none'
      : 'pointer-events-auto cursor-pointer';

    const handleGroupClick = (e: React.MouseEvent) => {
      if (options.isPreview || !options.onSelect) return;
      e.stopPropagation();
      options.onSelect();
    };

    const renderHandles = () =>
      pts.map((pt, idx) => (
        <circle
          key={`${key}-h-${idx}`}
          cx={pt.x}
          cy={pt.y}
          r={options.isSelected ? 4.5 : 3.5}
          fill="#0f172a"
          stroke={color}
          strokeWidth={1.8}
        />
      ));

    if (type === 'horizontal_line') {
      const priceText = anchors[0]
        ? formatAssetPrice(anchors[0].price, selectedSymbol)
        : '';
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={0}
            x2={plotRightLimit}
            y1={p0.y}
            y2={p0.y}
            stroke="transparent"
            strokeWidth={10}
          />
          <line
            x1={0}
            x2={plotRightLimit}
            y1={p0.y}
            y2={p0.y}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          {priceText && (
            <g transform={`translate(${Math.max(48, plotRightLimit - 66)}, ${Math.max(12, p0.y - 10)})`}>
              <rect
                width={62}
                height={18}
                rx={4}
                fill={color}
                fillOpacity={0.92}
              />
              <text
                x={31}
                y={12.5}
                textAnchor="middle"
                fill="#090d12"
                fontSize={10}
                fontWeight={700}
                fontFamily="JetBrains Mono, monospace"
              >
                {priceText}
              </text>
            </g>
          )}
          {options.isSelected && renderHandles()}
        </g>
      );
    }

    if (type === 'vertical_line') {
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={p0.x}
            x2={p0.x}
            y1={0}
            y2={plotBottomLimit}
            stroke="transparent"
            strokeWidth={10}
          />
          <line
            x1={p0.x}
            x2={p0.x}
            y1={0}
            y2={plotBottomLimit}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          {options.isSelected && renderHandles()}
        </g>
      );
    }

    if (type === 'trend_line' && p1) {
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke="transparent"
            strokeWidth={12}
          />
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          {renderHandles()}
        </g>
      );
    }

    if (type === 'ray' && p1) {
      const end = extendRayToBounds(p0, p1, plotRightLimit, plotBottomLimit);
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={p0.x}
            y1={p0.y}
            x2={end.x}
            y2={end.y}
            stroke="transparent"
            strokeWidth={12}
          />
          <line
            x1={p0.x}
            y1={p0.y}
            x2={end.x}
            y2={end.y}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          {renderHandles()}
        </g>
      );
    }

    if (type === 'trend_angle' && p1) {
      const deg = computeTrendAngleDeg(p0, p1);
      const refEndX = Math.min(plotRightLimit, p0.x + Math.max(54, Math.abs(p1.x - p0.x) * 0.75));
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={p0.x}
            y1={p0.y}
            x2={refEndX}
            y2={p0.y}
            stroke={color}
            strokeOpacity={0.45}
            strokeWidth={1.1}
            strokeDasharray="3 3"
          />
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke="transparent"
            strokeWidth={12}
          />
          <line
            x1={p0.x}
            y1={p0.y}
            x2={p1.x}
            y2={p1.y}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          <g transform={`translate(${p0.x + 14}, ${p0.y - 16})`}>
            <rect width={46} height={17} rx={4} fill="#111827" stroke={color} strokeWidth={1} />
            <text
              x={23}
              y={11.5}
              textAnchor="middle"
              fill="#e2e8f0"
              fontSize={10}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              {deg > 0 ? `+${deg}°` : `${deg}°`}
            </text>
          </g>
          {renderHandles()}
        </g>
      );
    }

    if (type === 'rectangle' && p1) {
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(2, Math.abs(p1.x - p0.x));
      const rh = Math.max(2, Math.abs(p1.y - p0.y));
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={color}
            fillOpacity={0.14}
            stroke={color}
            strokeWidth={strokeWidth}
            strokeDasharray={dashArray}
          />
          {renderHandles()}
        </g>
      );
    }

    if (type === 'price_range' && p1) {
      const rx = Math.min(p0.x, p1.x);
      const ry = Math.min(p0.y, p1.y);
      const rw = Math.max(16, Math.abs(p1.x - p0.x));
      const rh = Math.max(2, Math.abs(p1.y - p0.y));
      const diff = anchors[1] && anchors[0] ? anchors[1].price - anchors[0].price : 0;
      const pct =
        anchors[0] && Math.abs(anchors[0].price) > 0
          ? (diff / anchors[0].price) * 100
          : 0;
      const label = `${diff >= 0 ? '+' : ''}${formatAssetPrice(diff, selectedSymbol)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)`;
      const rangeColor = diff >= 0 ? '#10b981' : '#f43f5e';
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <rect
            x={rx}
            y={ry}
            width={rw}
            height={rh}
            fill={rangeColor}
            fillOpacity={0.14}
            stroke={rangeColor}
            strokeWidth={1.3}
            strokeDasharray={dashArray}
          />
          <line
            x1={rx + rw / 2}
            y1={p0.y}
            x2={rx + rw / 2}
            y2={p1.y}
            stroke={rangeColor}
            strokeWidth={1.6}
          />
          <g transform={`translate(${rx + rw / 2 - 58}, ${ry + rh / 2 - 10})`}>
            <rect width={116} height={20} rx={4} fill="#0f172a" stroke={rangeColor} strokeWidth={1} />
            <text
              x={58}
              y={13.5}
              textAnchor="middle"
              fill="#f8fafc"
              fontSize={9.5}
              fontWeight={700}
              fontFamily="JetBrains Mono, monospace"
            >
              {label}
            </text>
          </g>
          {renderHandles()}
        </g>
      );
    }

    if (type === 'parallel_channel' && p1) {
      if (!p2) {
        return (
          <g key={key} className={pointerClass} onClick={handleGroupClick}>
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray="4 3"
            />
            {renderHandles()}
          </g>
        );
      }
      const ch = computeParallelChannelLines(p0, p1, p2);
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <polygon
            points={ch.polygonPoints.map((pt) => `${pt.x},${pt.y}`).join(' ')}
            fill={color}
            fillOpacity={0.12}
          />
          <line
            x1={ch.baseLine.x1}
            y1={ch.baseLine.y1}
            x2={ch.baseLine.x2}
            y2={ch.baseLine.y2}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          <line
            x1={ch.parallelLine.x1}
            y1={ch.parallelLine.y1}
            x2={ch.parallelLine.x2}
            y2={ch.parallelLine.y2}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          <line
            x1={ch.midLine.x1}
            y1={ch.midLine.y1}
            x2={ch.midLine.x2}
            y2={ch.midLine.y2}
            stroke={color}
            strokeOpacity={0.65}
            strokeWidth={1.1}
            strokeDasharray="4 4"
          />
          {renderHandles()}
        </g>
      );
    }

    if (type === 'pitchfork' && p1) {
      if (!p2) {
        return (
          <g key={key} className={pointerClass} onClick={handleGroupClick}>
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray="4 3"
            />
            {renderHandles()}
          </g>
        );
      }
      const pf = computePitchforkGeometry(p0, p1, p2, plotRightLimit, plotBottomLimit);
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={pf.handleBar.x1}
            y1={pf.handleBar.y1}
            x2={pf.handleBar.x2}
            y2={pf.handleBar.y2}
            stroke={color}
            strokeOpacity={0.7}
            strokeWidth={1.2}
          />
          <line
            x1={pf.median.x1}
            y1={pf.median.y1}
            x2={pf.median.x2}
            y2={pf.median.y2}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          <line
            x1={pf.upperProng.x1}
            y1={pf.upperProng.y1}
            x2={pf.upperProng.x2}
            y2={pf.upperProng.y2}
            stroke={color}
            strokeWidth={1.35}
          />
          <line
            x1={pf.lowerProng.x1}
            y1={pf.lowerProng.y1}
            x2={pf.lowerProng.x2}
            y2={pf.lowerProng.y2}
            stroke={color}
            strokeWidth={1.35}
          />
          {renderHandles()}
        </g>
      );
    }

    if (type === 'pitchfan' && p1) {
      if (!p2) {
        return (
          <g key={key} className={pointerClass} onClick={handleGroupClick}>
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray="4 3"
            />
            {renderHandles()}
          </g>
        );
      }
      const fan = computePitchfanGeometry(p0, p1, p2, plotRightLimit, plotBottomLimit);
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <line
            x1={fan.handleBar.x1}
            y1={fan.handleBar.y1}
            x2={fan.handleBar.x2}
            y2={fan.handleBar.y2}
            stroke={color}
            strokeOpacity={0.65}
            strokeWidth={1.2}
            strokeDasharray="3 3"
          />
          {fan.rays.map((ray, rIdx) => (
            <line
              key={`${key}-ray-${rIdx}`}
              x1={ray.x1}
              y1={ray.y1}
              x2={ray.x2}
              y2={ray.y2}
              stroke={color}
              strokeWidth={rIdx === 2 ? strokeWidth : 1.2}
              strokeOpacity={rIdx === 2 ? 0.95 : 0.72}
            />
          ))}
          {renderHandles()}
        </g>
      );
    }

    if (type === 'triangle' && p1) {
      if (!p2) {
        return (
          <g key={key} className={pointerClass} onClick={handleGroupClick}>
            <line
              x1={p0.x}
              y1={p0.y}
              x2={p1.x}
              y2={p1.y}
              stroke={color}
              strokeWidth={strokeWidth}
              strokeDasharray="4 3"
            />
            {renderHandles()}
          </g>
        );
      }
      return (
        <g key={key} className={pointerClass} onClick={handleGroupClick}>
          <polygon
            points={`${p0.x},${p0.y} ${p1.x},${p1.y} ${p2.x},${p2.y}`}
            fill={color}
            fillOpacity={0.16}
            stroke={color}
            strokeWidth={strokeWidth}
          />
          {renderHandles()}
        </g>
      );
    }

    return <g key={key}>{renderHandles()}</g>;
  };

  const previewDrawingSpec = useMemo(() => {
    if (!activeDrawingTool || !hoverScreenPoint) return null;
    const toolDef = DRAWING_TOOL_MAP[activeDrawingTool];
    if (draftAnchors.length === 0) {
      // Single-point live crosshair preview for 1-point tools (horizontal/vertical line)
      if (toolDef.requiredPoints === 1) {
        const hoverAnchor = screenToAnchor(hoverScreenPoint);
        return {
          type: activeDrawingTool,
          pts: [hoverScreenPoint],
          anchors: hoverAnchor ? [hoverAnchor] : [],
          color: toolDef.defaultColor,
        };
      }
      return null;
    }

    const projectedPts = draftAnchors
      .map((anchor) => anchorToScreen(anchor))
      .filter((pt): pt is ScreenPoint => pt !== null);
    if (projectedPts.length !== draftAnchors.length) return null;

    const hoverAnchor = screenToAnchor(hoverScreenPoint);
    return {
      type: activeDrawingTool,
      pts: [...projectedPts, hoverScreenPoint],
      anchors: hoverAnchor ? [...draftAnchors, hoverAnchor] : draftAnchors,
      color: toolDef.defaultColor,
    };
  }, [activeDrawingTool, anchorToScreen, draftAnchors, hoverScreenPoint, screenToAnchor]);

  const renderChartStyleIcon = (style: ChartStyle, className = 'w-4 h-4') => {
    if (style === 'area') {
      return (
        <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
          <path
            d="M2 13L6.2 8.8L9.6 11.2L15.5 4.8V15H2V13Z"
            fill="currentColor"
            fillOpacity="0.32"
          />
          <path
            d="M2 13L6.2 8.8L9.6 11.2L15.5 4.8"
            stroke="currentColor"
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      );
    }
    if (style === 'bars') {
      return (
        <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
          <path
            d="M5.5 3.5V14.5M3.2 8H5.5M5.5 11H7.8M12.5 4.5V13.5M10.2 10.5H12.5M12.5 6.5H14.8"
            stroke="currentColor"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
        </svg>
      );
    }
    if (style === 'heiken_ashi') {
      return (
        <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
          <path d="M5.5 3V5.5M5.5 12.5V15M12.5 2.5V4.5M12.5 10.5V13.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          <rect x="3.5" y="5.5" width="4" height="7" rx="0.8" fill="currentColor" />
          <rect x="10.5" y="4.5" width="4" height="6" rx="0.8" fill="currentColor" fillOpacity="0.85" />
        </svg>
      );
    }
    return (
      <svg viewBox="0 0 18 18" fill="none" className={className} aria-hidden="true">
        <path d="M5.5 3V5.5M5.5 11.5V14.5M12.5 4.5V7M12.5 13V15.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        <rect x="3.6" y="5.5" width="3.8" height="6" rx="0.8" fill="currentColor" />
        <rect x="10.6" y="7" width="3.8" height="6" rx="0.8" stroke="currentColor" strokeWidth="1.4" fill="currentColor" fillOpacity="0.25" />
      </svg>
    );
  };

  const chartStyleOptions: { id: ChartStyle; label: string }[] = [
    { id: 'area', label: 'Area' },
    { id: 'candles', label: 'Candles' },
    { id: 'bars', label: 'Bars' },
    { id: 'heiken_ashi', label: 'Heiken Ashi' },
  ];

  const isLightTheme = themeTemplate === 'light';
  const chartSectionBg =
    themeTemplate === 'light'
      ? 'bg-[#f8fafc]'
      : themeTemplate === 'twilight'
        ? 'bg-[#161e2e]'
        : 'bg-[#131722]';
  const chartCanvasBg =
    themeTemplate === 'light'
      ? 'bg-[#f8fafc]'
      : themeTemplate === 'twilight'
        ? 'bg-gradient-to-b from-[#172033] to-[#131a29]'
        : isRealPair
          ? 'bg-[#131722]'
          : 'bg-gradient-to-b from-[#131822] to-[#0e131b]';

  return (
    <section
      aria-label="Interactive Market Chart"
      className={`flex-1 min-h-[250px] md:min-h-[280px] lg:min-h-0 flex flex-col relative ${chartSectionBg}`}
    >
      {/* Full-Height Chart Canvas Area */}
      <div
        className={`relative flex-1 min-h-[240px] md:min-h-[280px] overflow-hidden ${chartCanvasBg}`}
      >
        {/* Subtle, non-distracting background watermark (opacity 0.05) */}
        <div
          aria-hidden="true"
          className="pointer-events-none select-none absolute inset-0 flex items-center justify-center z-0 opacity-[0.05]"
        >
          <div className="text-center">
            <div className={`text-6xl sm:text-8xl font-black tracking-[0.2em] ${isLightTheme ? 'text-slate-900' : 'text-slate-200'}`}>
              {accountMode}
            </div>
            <div className={`text-xs sm:text-sm font-mono uppercase tracking-[0.28em] mt-1 ${isLightTheme ? 'text-slate-700' : 'text-slate-300'}`}>
              {currentAsset.pair} · {timeframe}
            </div>
          </div>
        </div>

        <div
          ref={chartContainerRef}
          data-testid="trading-chart-canvas"
          onPointerDown={() => {
            if (mobileToolsOpen) {
              setMobileToolsOpen(false);
              setDrawingMenuOpen(false);
              setShowQuickTfMenu(false);
              setChartTypeMenuOpen(false);
            }
            if (showPairInfo) {
              setShowPairInfo(false);
            }
          }}
          className={`w-full h-full relative z-[1] touch-none select-none ${showOfficialTvWidget ? 'hidden' : 'block'}`}
        />

        {showOfficialTvWidget && isRealMarketSymbol(selectedSymbol) && (
          <div
            data-testid="tradingview-widget-container"
            className="absolute inset-0 z-[6] bg-[#131722] flex flex-col"
          >
            <div className="px-3 py-1.5 bg-[#1b202d] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="font-semibold text-slate-200">
                Official TradingView Live Chart ·{' '}
                <span className="font-mono text-[#2dd4bf]">{tvSymbol}</span>{' '}
                ({timeframe === '15s' ? '1m TradingView sync' : timeframe})
              </span>
              <button
                type="button"
                onClick={() => setChartViewMode('interactive')}
                className="px-2 py-0.5 rounded bg-[#089981]/20 hover:bg-[#089981]/35 text-[#2dd4bf] font-semibold cursor-pointer"
              >
                Back to Trade Overlay Chart
              </button>
            </div>
            <iframe
              key={`${selectedSymbol}-${timeframe}`}
              title={`TradingView Live Chart ${tvSymbol ?? selectedSymbol}`}
              data-testid="tradingview-widget-iframe"
              src={buildTradingViewWidgetUrl(selectedSymbol, timeframe)}
              className="w-full flex-1 border-0 bg-[#131722]"
              referrerPolicy="no-referrer-when-downgrade"
            />
          </div>
        )}

        {/* Top-Left HUD: Desktop Floating Asset Card + Mobile Briefcase (0) + Live UTC Clock & PAIR INFORMATION */}
        {!showOfficialTvWidget && (
        <div className="absolute top-2.5 left-2.5 lg:top-3 lg:left-3 z-[20] flex flex-col items-start gap-2">
          {/* Desktop Floating Quotex Asset Card & Tools (hidden on mobile phones) */}
          <div
            data-testid="desktop-chart-toolbar"
            className="hidden lg:flex items-center gap-2"
          >
            <AssetSelector
              selectedSymbol={selectedSymbol}
              onSelectSymbol={onSelectSymbol}
              quotes={quotes}
              payouts={payouts}
              otcControls={otcControls}
              forexMarketOpen={forexMarketOpen}
              variant="compactCard"
            />

            <button
              type="button"
              data-testid="sr-toggle"
              aria-pressed={showSupportResistance}
              title="Toggle Support & Resistance lines"
              onClick={() => setShowSupportResistance((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-mono font-bold border transition-colors cursor-pointer whitespace-nowrap shadow-md ${
                isLightTheme
                  ? showSupportResistance
                    ? 'bg-white/95 border-slate-300 text-slate-900'
                    : 'bg-slate-100/95 hover:bg-slate-200 border-slate-300 text-slate-500'
                  : showSupportResistance
                    ? 'bg-[#171e2b]/95 border-slate-400/35 text-slate-100'
                    : 'bg-[#0e131b]/90 hover:bg-[#171e2b] border-white/[0.08] text-slate-400'
              }`}
            >
              S/R
            </button>

            {isRealPair && tvSymbol && (
              <button
                type="button"
                data-testid="tv-live-sync-toggle"
                aria-pressed={showOfficialTvWidget}
                onClick={() =>
                  setChartViewMode((prev) =>
                    prev === 'interactive' ? 'tradingview' : 'interactive'
                  )
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors cursor-pointer whitespace-nowrap shadow-md ${
                  showOfficialTvWidget
                    ? 'bg-[#2962ff]/20 border-[#2962ff]/60 text-[#60a5fa]'
                    : isLightTheme
                      ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
                      : 'bg-[#0e131b]/90 hover:bg-[#171e2b] border-white/[0.09] text-slate-200'
                }`}
              >
                <CandlestickChart className="w-3.5 h-3.5 text-[#2962ff]" aria-hidden="true" />
                <span>TradingView Live Sync</span>
              </button>
            )}

            <span
              data-testid="chart-feed-source"
              className={`px-2 py-1 rounded-md border text-[10px] font-mono font-semibold ${
                isRealPair
                  ? forexMarketOpen
                    ? isLightTheme
                      ? 'border-emerald-500/45 bg-emerald-50 text-emerald-700'
                      : 'border-[#089981]/40 bg-[#089981]/15 text-[#2dd4bf]'
                    : isLightTheme
                      ? 'border-rose-400/50 bg-rose-50 text-rose-700'
                      : 'border-rose-500/40 bg-rose-500/15 text-rose-300'
                  : otcFeedMode === 'EXTERNAL_API_LIVE'
                    ? isLightTheme
                      ? 'border-emerald-500/45 bg-emerald-50 text-emerald-700'
                      : 'border-[#00c853]/40 bg-[#00c853]/15 text-[#00e676]'
                    : isLightTheme
                      ? 'border-amber-500/45 bg-amber-100 text-amber-800'
                      : 'border-amber-400/30 bg-amber-400/10 text-amber-300'
              }`}
            >
              {isRealPair
                ? forexMarketOpen
                  ? `REAL · ${tvSymbol ?? 'FX'}`
                  : 'Weekend Closed'
                : otcFeedMode === 'EXTERNAL_API_LIVE'
                  ? 'OTC · API'
                  : 'OTC · 24/7'}
            </span>
          </div>

          <div className="flex items-start gap-2.5">
            {/* Mobile Top-Left 3-Dot Tools Stack & Briefcase (matches Quotex mobile layout) */}
            <div className="lg:hidden flex flex-col items-start gap-1.5 relative">
              <button
                type="button"
                data-testid="mobile-chart-tools-btn"
                aria-label={mobileToolsOpen ? 'Close chart tools menu' : 'Open chart tools menu'}
                aria-expanded={mobileToolsOpen}
                onClick={() => {
                  setMobileToolsOpen((prev) => {
                    const next = !prev;
                    if (!next) {
                      setDrawingMenuOpen(false);
                      setShowQuickTfMenu(false);
                      setChartTypeMenuOpen(false);
                    }
                    return next;
                  });
                  setShowPairInfo(false);
                }}
                className={`relative w-9 h-9 rounded-[9px] border flex items-center justify-center shadow-lg cursor-pointer transition-colors shrink-0 ${
                  mobileToolsOpen
                    ? 'bg-[#2563eb] border-[#3b82f6] text-white'
                    : isLightTheme
                      ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
                      : 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-white/[0.12] text-white'
                }`}
              >
                <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
                {mobileToolsOpen && (
                  <span
                    aria-hidden="true"
                    className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-[#1a202c] border border-white/25 text-white flex items-center justify-center shadow"
                  >
                    <X className="w-2.5 h-2.5" />
                  </span>
                )}
              </button>

              {!mobileToolsOpen && onOpenMobileTrades && (
                <button
                  type="button"
                  onClick={onOpenMobileTrades}
                  data-testid="mobile-trades-bag-btn"
                  aria-label={`Open trade history, ${mobileTradesCount ?? activeTrades.length} active trades`}
                  className="relative w-9 h-9 rounded-[9px] bg-[#262e3d]/95 hover:bg-[#313b4f] border border-white/[0.12] text-white flex items-center justify-center shadow-lg cursor-pointer transition-colors shrink-0"
                >
                  <Briefcase className="w-4 h-4 text-slate-100" aria-hidden="true" />
                  <span
                    data-testid="mobile-trades-bag-count"
                    className="absolute -top-1.5 -right-1.5 min-w-[17px] h-[17px] px-1 rounded-full bg-[#0284c7] border border-[#0b0e11] text-[10px] font-mono tabular-nums font-bold text-white flex items-center justify-center shadow"
                  >
                    {mobileTradesCount ?? activeTrades.length}
                  </span>
                </button>
              )}

              {mobileToolsOpen && (
                <div
                  data-testid="mobile-chart-tools-menu"
                  className="flex flex-col items-start gap-1.5 z-[25]"
                >
                  {/* 1. Pen / Drawing Tools */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="mobile-chart-pen-btn"
                      aria-label="Chart drawing tools"
                      aria-expanded={drawingMenuOpen}
                      onClick={() => {
                        setDrawingMenuOpen((prev) => !prev);
                        setShowQuickTfMenu(false);
                        setChartTypeMenuOpen(false);
                      }}
                      className={`w-9 h-9 rounded-[9px] border flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                        drawingMenuOpen || activeDrawingTool !== null
                          ? 'bg-white border-white text-[#1e2433]'
                          : 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-white/[0.12] text-white'
                      }`}
                    >
                      <Pencil className="w-4 h-4" aria-hidden="true" />
                    </button>

                    {drawingMenuOpen && (
                      <div
                        data-testid="mobile-drawings-menu"
                        className="absolute left-11 top-0 w-48 max-h-[min(320px,calc(100vh-240px))] overflow-y-auto rounded-xl bg-[#252b38] border border-white/[0.14] p-1.5 shadow-2xl z-30"
                      >
                        <div className="space-y-0.5">
                          {DRAWING_TOOLS.map((tool) => {
                            const isSelectedTool = activeDrawingTool === tool.id;
                            return (
                              <button
                                key={`mob-${tool.id}`}
                                type="button"
                                data-testid={`mobile-drawing-tool-${tool.id}`}
                                onClick={() => handleSelectDrawingTool(tool.id)}
                                className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-xs font-semibold text-left transition-colors cursor-pointer ${
                                  isSelectedTool
                                    ? 'bg-[#363f52] text-white'
                                    : 'text-slate-100 hover:bg-white/[0.08]'
                                }`}
                              >
                                <span>{tool.label}</span>
                                <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                              </button>
                            );
                          })}
                        </div>
                        {drawings.length > 0 && (
                          <div className="mt-1.5 pt-1.5 border-t border-white/[0.08]">
                            <button
                              type="button"
                              data-testid="mobile-clear-drawings-btn"
                              onClick={() => {
                                handleClearDrawings();
                                setDrawingMenuOpen(false);
                                setMobileToolsOpen(false);
                              }}
                              className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                            >
                              <span>Clear Drawings ({drawings.length})</span>
                              <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* 2. Timeframe Selector */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="mobile-chart-tf-btn"
                      aria-label="Chart candle timeframe"
                      aria-expanded={showQuickTfMenu}
                      onClick={() => {
                        setShowQuickTfMenu((prev) => !prev);
                        setDrawingMenuOpen(false);
                        setChartTypeMenuOpen(false);
                      }}
                      className={`w-9 h-9 rounded-[9px] border text-[12px] font-mono font-bold flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                        showQuickTfMenu
                          ? 'bg-white border-white text-[#1e2433]'
                          : 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-white/[0.12] text-white'
                      }`}
                    >
                      {timeframe}
                    </button>

                    {showQuickTfMenu && (
                      <div
                        data-testid="mobile-timeframe-menu"
                        className="absolute left-11 -top-9 w-56 rounded-xl bg-[#2a303e] border border-white/[0.14] p-2 shadow-2xl z-30"
                      >
                        <div className="grid grid-cols-3 gap-1.5">
                          {TIMEFRAME_OPTIONS.map((tf) => {
                            const active = timeframe === tf.value;
                            return (
                              <button
                                key={`mob-tf-${tf.value}`}
                                type="button"
                                data-testid={`mobile-timeframe-option-${tf.value}`}
                                onClick={() => {
                                  onChangeTimeframe(tf.value);
                                  setShowQuickTfMenu(false);
                                  setMobileToolsOpen(false);
                                }}
                                className={`h-9 rounded-lg text-xs font-mono font-semibold transition-colors cursor-pointer ${
                                  active
                                    ? 'bg-[#3e4659] text-white border border-white/20'
                                    : 'text-slate-200 hover:bg-white/[0.08]'
                                }`}
                              >
                                {tf.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* 3. Chart Candle Type Selector */}
                  <div className="relative">
                    <button
                      type="button"
                      data-testid="mobile-chart-style-btn"
                      aria-label="Chart candle type"
                      aria-expanded={chartTypeMenuOpen}
                      onClick={() => {
                        setChartTypeMenuOpen((prev) => !prev);
                        setDrawingMenuOpen(false);
                        setShowQuickTfMenu(false);
                      }}
                      className={`w-9 h-9 rounded-[9px] border flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                        chartTypeMenuOpen
                          ? 'bg-white border-white text-[#1e2433]'
                          : 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-white/[0.12] text-white'
                      }`}
                    >
                      {renderChartStyleIcon(chartStyle, 'w-4 h-4')}
                    </button>

                    {chartTypeMenuOpen && (
                      <div
                        data-testid="mobile-chart-type-menu"
                        role="menu"
                        aria-label="Mobile chart candle styles"
                        className="absolute left-11 top-0 w-44 rounded-xl bg-[#252b38] border border-white/[0.14] p-1.5 shadow-2xl z-30 flex flex-col gap-0.5"
                      >
                        {chartStyleOptions.map((option) => {
                          const isActiveStyle = chartStyle === option.id;
                          return (
                            <button
                              key={`mob-style-${option.id}`}
                              type="button"
                              role="menuitemradio"
                              aria-checked={isActiveStyle}
                              data-testid={`mobile-chart-style-${option.id}`}
                              onClick={() => {
                                handleSelectChartStyle(option.id);
                                setChartTypeMenuOpen(false);
                                setMobileToolsOpen(false);
                              }}
                              className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold text-left transition-colors cursor-pointer ${
                                isActiveStyle
                                  ? 'text-slate-300 bg-white/[0.08]'
                                  : 'text-white hover:bg-white/[0.08]'
                              }`}
                            >
                              {renderChartStyleIcon(
                                option.id,
                                `w-4 h-4 shrink-0 ${isActiveStyle ? 'text-slate-300' : 'text-white'}`
                              )}
                              <span>{option.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* 4. Crosshair / Magnet Toggle */}
                  <button
                    type="button"
                    data-testid="mobile-chart-crosshair-btn"
                    aria-label="Toggle crosshair"
                    aria-pressed={crosshairMagnet}
                    onClick={() => {
                      setCrosshairMagnet((prev) => !prev);
                      setMobileToolsOpen(false);
                    }}
                    className={`w-9 h-9 rounded-[9px] border flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                      crosshairMagnet
                        ? 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-white/[0.12] text-white'
                        : 'bg-[#181e29]/95 border-white/[0.06] text-slate-500'
                    }`}
                  >
                    {crosshairMagnet ? (
                      <Crosshair className="w-4 h-4" aria-hidden="true" />
                    ) : (
                      <RotateCcw className="w-4 h-4" aria-hidden="true" />
                    )}
                  </button>

                  {/* 5. Support & Resistance Toggle */}
                  <button
                    type="button"
                    data-testid="mobile-chart-sr-btn"
                    aria-label="Toggle Support and Resistance lines"
                    aria-pressed={showSupportResistance}
                    onClick={() => {
                      setShowSupportResistance((prev) => !prev);
                      setMobileToolsOpen(false);
                    }}
                    className={`w-9 h-8 rounded-[8px] border text-[10px] font-mono font-bold flex items-center justify-center shadow-lg cursor-pointer transition-colors ${
                      showSupportResistance
                        ? 'bg-[#262e3d]/95 hover:bg-[#313b4f] border-sky-400/35 text-sky-300'
                        : 'bg-[#181e29]/95 border-white/[0.06] text-slate-500'
                    }`}
                  >
                    S/R
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-col items-start gap-1 md:gap-1.5">
              <div className="flex items-center gap-1.5 text-[10px] md:text-[11px] font-mono tabular-nums select-none">
                <span
                  className={`w-1.5 h-1.5 rounded-full pointer-events-none ${
                    isRealWeekendClosed ? 'bg-rose-400' : 'bg-[#089981]'
                  }`}
                  aria-hidden="true"
                />
                <span
                  ref={clockTextRef}
                  className={`font-semibold pointer-events-none ${
                    isLightTheme ? 'text-slate-800' : 'text-slate-100'
                  }`}
                >
                  {formatTimeWithOffset(Date.now() + clockOffsetMs, timezoneOffsetMinutes, true)}
                </span>
                <span className={`pointer-events-none ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                  {clockZoneLabel}
                </span>

                {/* Compact circular (i) button on mobile matching Quotex screenshot */}
                <button
                  type="button"
                  data-testid="mobile-pair-info-btn"
                  aria-label="Pair information"
                  onClick={() => setShowPairInfo((prev) => !prev)}
                  className={`lg:hidden w-5 h-5 rounded-full border flex items-center justify-center cursor-pointer transition-colors ml-0.5 ${
                    isLightTheme
                      ? 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-700'
                      : 'bg-[#2563eb]/20 hover:bg-[#2563eb]/35 border-[#3b82f6]/45 text-[#60a5fa]'
                  }`}
                >
                  <Info className="w-3 h-3" aria-hidden="true" />
                </button>
              </div>

              <div className="relative">
                <button
                  type="button"
                  onClick={() => setShowPairInfo((prev) => !prev)}
                  className={`hidden lg:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] font-bold tracking-wider uppercase cursor-pointer transition-colors ${
                    isLightTheme
                      ? 'bg-sky-50 hover:bg-sky-100 border-sky-300 text-sky-700'
                      : 'bg-[#1a2942]/85 hover:bg-[#1e3150] border-blue-500/25 text-[#3b82f6]'
                  }`}
                >
                  <Info className={`w-3.5 h-3.5 ${isLightTheme ? 'text-sky-600' : 'text-[#3b82f6]'}`} aria-hidden="true" />
                  PAIR INFORMATION
                </button>

            {showPairInfo && (
              <div className={`mt-1.5 w-56 md:w-60 rounded-lg border p-2.5 shadow-xl text-xs space-y-1.5 ${
                isLightTheme
                  ? 'bg-white/95 border-slate-200 text-slate-800'
                  : 'bg-[#141b24]/95 border-white/[0.1] text-slate-200'
              }`}>
                <div className={`flex items-center justify-between font-bold ${isLightTheme ? 'text-slate-900' : 'text-white'}`}>
                  <span>{currentAsset.pair}</span>
                  <span className="text-[#00c853] font-mono">{currentPayout}%</span>
                </div>
                <div className={`flex items-center justify-between text-[11px] ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                  <span>Feed Type</span>
                  <span className={`font-mono ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                    {isRealPair
                      ? `Real Market (${tvSymbol ?? 'FX'})`
                      : otcFeedMode === 'EXTERNAL_API_LIVE'
                        ? 'Quotex OTC API'
                        : 'OTC 24/7'}
                  </span>
                </div>
                <div className={`flex items-center justify-between text-[11px] ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                  <span>Precision</span>
                  <span className={`font-mono ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                    {currentAsset.decimals} decimals
                  </span>
                </div>
                <div className={`flex items-center justify-between text-[11px] ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>
                  <span>Live Quote</span>
                  <span className={`font-mono tabular-nums ${isLightTheme ? 'text-slate-800' : 'text-slate-200'}`}>
                    {livePrice > 0 ? formatAssetPrice(livePrice, selectedSymbol) : '—'}
                  </span>
                </div>
              </div>
            )}
              </div>
            </div>
          </div>
        </div>
        )}

        {/* Bottom-Center Desktop Zoom Controls (- | +) matching Quotex reference */}
        {!showOfficialTvWidget && (
          <div
            data-testid="chart-zoom-controls"
            className={`hidden lg:inline-flex items-center absolute bottom-7 2xl:bottom-9 left-1/2 -translate-x-1/2 z-[4] border rounded-md overflow-hidden shadow-md ${
              isLightTheme
                ? 'bg-white/95 border-slate-300'
                : 'bg-[#202736]/90 border-white/[0.09]'
            }`}
          >
            <button
              type="button"
              onClick={() => handleZoomStep('out')}
              aria-label="Zoom out chart"
              title="Zoom out"
              className={`w-6 h-6 2xl:w-7 2xl:h-7 flex items-center justify-center transition-colors cursor-pointer border-r ${
                isLightTheme
                  ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-100 border-slate-200'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.08] border-white/[0.08]'
              }`}
            >
              <Minus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => handleZoomStep('in')}
              aria-label="Zoom in chart"
              title="Zoom in"
              className={`w-6 h-6 2xl:w-7 2xl:h-7 flex items-center justify-center transition-colors cursor-pointer ${
                isLightTheme
                  ? 'text-slate-600 hover:text-slate-950 hover:bg-slate-100'
                  : 'text-slate-300 hover:text-white hover:bg-white/[0.08]'
              }`}
            >
              <Plus className="w-3 2xl:w-3.5 h-3 2xl:h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Bottom-Left Floating Controls (Desktop Only — on mobile moved inside top-left 3-dot menu for clean chart bottom) */}
        <div className="hidden lg:flex absolute left-3 bottom-7 2xl:left-3.5 2xl:bottom-8 z-[15] flex-col gap-1 2xl:gap-1.5">
          <div className="relative">
            <button
              type="button"
              data-testid="chart-pen-tool-btn"
              onClick={() => {
                setDrawingMenuOpen((prev) => !prev);
                setShowQuickTfMenu(false);
                setChartTypeMenuOpen(false);
              }}
              title="Drawing tools"
              aria-label="Chart drawing tools"
              aria-expanded={drawingMenuOpen}
              className={`w-9 h-9 2xl:w-10 2xl:h-10 rounded-[7px] border flex items-center justify-center transition-colors cursor-pointer shadow-sm ${
                drawingMenuOpen || activeDrawingTool !== null
                  ? 'bg-white border-white text-[#1e2433]'
                  : isLightTheme
                    ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-[#222938]/90 hover:bg-[#2b3447] border-white/[0.09] text-slate-200'
              }`}
            >
              <Pencil className="w-3.5 h-3.5 2xl:w-4 2xl:h-4" aria-hidden="true" />
            </button>

            {drawingMenuOpen && (
              <div
                data-testid="chart-drawings-menu"
                className="absolute left-11 2xl:left-12 bottom-0 w-48 max-h-[min(370px,calc(100vh-220px))] overflow-y-auto rounded-lg bg-[#1c212d] border border-white/[0.12] p-1.5 shadow-2xl z-30"
              >
                <div className="space-y-0.5">
                  {DRAWING_TOOLS.map((tool) => {
                    const isSelectedTool = activeDrawingTool === tool.id;
                    return (
                      <button
                        key={tool.id}
                        type="button"
                        data-testid={`drawing-tool-${tool.id}`}
                        onClick={() => handleSelectDrawingTool(tool.id)}
                        className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[12px] font-semibold text-left transition-colors cursor-pointer ${
                          isSelectedTool
                            ? 'bg-[#2b3344] text-white'
                            : 'text-slate-100 hover:bg-[#2a3142]'
                        }`}
                      >
                        <span>{tool.label}</span>
                        <ChevronRight className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                      </button>
                    );
                  })}
                </div>
                {drawings.length > 0 && (
                  <div className="mt-1.5 pt-1.5 border-t border-white/[0.08]">
                    <button
                      type="button"
                      data-testid="clear-all-drawings-btn"
                      onClick={() => {
                        handleClearDrawings();
                        setDrawingMenuOpen(false);
                      }}
                      className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[11px] font-semibold text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <span>Clear Drawings ({drawings.length})</span>
                      <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="relative">
            <button
              type="button"
              data-testid="bottom-timeframe-toggle"
              onClick={() => {
                setShowQuickTfMenu((prev) => !prev);
                setDrawingMenuOpen(false);
                setChartTypeMenuOpen(false);
              }}
              title="Candle timeframe"
              aria-label="Quick candle timeframe"
              aria-expanded={showQuickTfMenu}
              className={`w-9 h-9 2xl:w-10 2xl:h-10 rounded-[7px] border text-[12px] 2xl:text-[13px] font-mono font-bold flex items-center justify-center transition-colors cursor-pointer shadow-sm ${
                showQuickTfMenu
                  ? 'bg-white border-white text-[#1e2433]'
                  : isLightTheme
                    ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
                    : 'bg-[#222938]/95 hover:bg-[#2b3447] border-white/[0.12] text-white'
              }`}
            >
              {timeframe}
            </button>
            {showQuickTfMenu && (
              <div
                data-testid="bottom-timeframe-menu"
                className="absolute left-11 2xl:left-12 bottom-0 flex items-center gap-1 p-1 rounded-md bg-[#1f2634] border border-white/[0.12] shadow-xl z-20"
              >
                {TIMEFRAME_OPTIONS.map((tf) => (
                  <button
                    key={`quick-${tf.value}`}
                    type="button"
                    data-testid={`bottom-timeframe-option-${tf.value}`}
                    onClick={() => {
                      onChangeTimeframe(tf.value);
                      setShowQuickTfMenu(false);
                    }}
                    className={`px-2 py-1 rounded text-[11px] font-mono font-bold cursor-pointer ${
                      timeframe === tf.value
                        ? 'bg-[#00c853] text-black'
                        : 'text-slate-300 hover:bg-white/[0.08]'
                    }`}
                  >
                    {tf.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Chart / Candle Type Selector (Area, Candles, Bars, Heiken Ashi) */}
          <div className="relative">
            <button
              type="button"
              data-testid="chart-type-toggle"
              onClick={() => {
                setChartTypeMenuOpen((prev) => !prev);
                setDrawingMenuOpen(false);
                setShowQuickTfMenu(false);
              }}
              title="Chart candle type"
              aria-label="Chart candle type"
              aria-expanded={chartTypeMenuOpen}
              className={`relative w-9 h-9 2xl:w-10 2xl:h-10 rounded-[7px] border flex items-center justify-center transition-colors cursor-pointer shadow-sm ${
                chartTypeMenuOpen
                  ? 'bg-white border-white text-[#1e2433]'
                  : isLightTheme
                    ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-700'
                    : 'bg-[#222938]/90 hover:bg-[#2b3447] border-white/[0.09] text-slate-200'
              }`}
            >
              {renderChartStyleIcon(chartStyle, 'w-[17px] h-[17px] 2xl:w-[19px] 2xl:h-[19px]')}
              {chartTypeMenuOpen && (
                <span
                  aria-hidden="true"
                  className="absolute -right-[5px] top-1/2 -translate-y-1/2 w-2.5 h-2.5 bg-white rotate-45 rounded-[1px]"
                />
              )}
            </button>

            {chartTypeMenuOpen && (
              <div
                data-testid="chart-type-menu"
                role="menu"
                aria-label="Chart candle styles"
                className="absolute left-11 2xl:left-12 -bottom-9 w-44 rounded-xl bg-[#1c212d] border border-white/[0.12] p-1.5 shadow-2xl z-30 flex flex-col gap-0.5"
              >
                {chartStyleOptions.map((option) => {
                  const isActiveStyle = chartStyle === option.id;
                  return (
                    <button
                      key={option.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={isActiveStyle}
                      data-testid={`chart-style-${option.id}`}
                      onClick={() => {
                        handleSelectChartStyle(option.id);
                        setChartTypeMenuOpen(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-semibold text-left transition-colors cursor-pointer ${
                        isActiveStyle
                          ? 'text-slate-400 bg-white/[0.04]'
                          : 'text-white hover:bg-white/[0.08]'
                      }`}
                    >
                      {renderChartStyleIcon(
                        option.id,
                        `w-4 h-4 shrink-0 ${isActiveStyle ? 'text-slate-400' : 'text-white'}`
                      )}
                      <span>{option.label}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="chart-crosshair-toggle"
            onClick={() => setCrosshairMagnet((prev) => !prev)}
            title="Toggle crosshair"
            aria-label="Toggle crosshair"
            className={`w-9 h-9 2xl:w-10 2xl:h-10 rounded-[7px] border flex items-center justify-center transition-colors cursor-pointer shadow-sm ${
              crosshairMagnet
                ? isLightTheme
                  ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-700'
                  : 'bg-[#222938]/90 hover:bg-[#2b3447] border-white/[0.09] text-slate-200'
                : 'bg-[#181e29]/90 border-white/[0.05] text-slate-500'
            }`}
          >
            {crosshairMagnet ? (
              <Crosshair className="w-3.5 h-3.5 2xl:w-4 2xl:h-4" aria-hidden="true" />
            ) : (
              <RotateCcw className="w-3.5 h-3.5 2xl:w-4 2xl:h-4" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Bottom-Left Stacked OHLC Readout (Desktop Only — clean chart bottom on mobile) */}
        {displayBar && (
          <div
            data-testid="chart-ohlc-stack"
            className={`hidden lg:block pointer-events-none select-none absolute left-14 bottom-7 2xl:left-16 2xl:bottom-8 z-[4] text-[10px] 2xl:text-[10.5px] font-mono tabular-nums leading-[1.3] space-y-0.5 transition-opacity duration-100 ${
              chartTypeMenuOpen || drawingMenuOpen || showQuickTfMenu ? 'opacity-0' : 'opacity-100'
            } ${
              isLightTheme ? 'text-slate-800' : 'text-slate-200'
            }`}
          >
            <div className="flex items-center gap-1.5">
              <span className={`w-10 ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>Open:</span>
              <span className="font-semibold">{formatAssetPrice(displayBar.open, selectedSymbol)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`w-10 ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>Close:</span>
              <span className="font-semibold">{formatAssetPrice(displayBar.close, selectedSymbol)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`w-10 ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>High:</span>
              <span className="font-semibold">{formatAssetPrice(displayBar.high, selectedSymbol)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className={`w-10 ${isLightTheme ? 'text-slate-500' : 'text-slate-400'}`}>Low:</span>
              <span className="font-semibold">{formatAssetPrice(displayBar.low, selectedSymbol)}</span>
            </div>
          </div>
        )}

        {/* Active Drawing Tool Status Banner & Selected Drawing Controls */}
        {!showOfficialTvWidget && (activeDrawingTool || selectedDrawingId) && (
          <div
            data-testid="chart-drawing-status-bar"
            className="absolute top-12 lg:top-3 left-1/2 -translate-x-1/2 z-[22] flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#1c2230]/95 border border-sky-400/35 text-xs text-slate-100 shadow-xl whitespace-nowrap"
          >
            {activeDrawingTool ? (
              <>
                <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse" />
                <span className="font-semibold">
                  {DRAWING_TOOL_MAP[activeDrawingTool].label}: Click point{' '}
                  {Math.min(
                    draftAnchors.length + 1,
                    DRAWING_TOOL_MAP[activeDrawingTool].requiredPoints
                  )}{' '}
                  of {DRAWING_TOOL_MAP[activeDrawingTool].requiredPoints}
                </span>
                <button
                  type="button"
                  data-testid="cancel-drawing-tool-btn"
                  onClick={() => {
                    setActiveDrawingTool(null);
                    setDraftAnchors([]);
                    setHoverScreenPoint(null);
                  }}
                  aria-label="Cancel drawing tool"
                  className="ml-1 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/10 hover:bg-white/20 text-[11px] font-semibold cursor-pointer"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
              </>
            ) : selectedDrawingId ? (
              <>
                <span className="font-semibold text-slate-200">Drawing selected</span>
                <button
                  type="button"
                  data-testid="delete-selected-drawing-btn"
                  onClick={() => handleDeleteDrawing(selectedDrawingId)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/35 text-rose-300 text-[11px] font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" aria-hidden="true" />
                  <span>Delete</span>
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDrawingId(null)}
                  aria-label="Deselect drawing"
                  className="p-0.5 rounded hover:bg-white/10 text-slate-400 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </>
            ) : null}
          </div>
        )}

        {/* Drawing Capture Overlay (active only when placing a drawing tool) */}
        {!showOfficialTvWidget && activeDrawingTool && (
          <div
            data-testid="chart-drawing-capture"
            onPointerMove={handleCapturePointerMove}
            onPointerLeave={() => setHoverScreenPoint(null)}
            onClick={handleCaptureClick}
            className="absolute inset-0 z-[12] cursor-crosshair"
          />
        )}

        {/* On-Chart Visual Overlay: Swing Extremes + Dashed Current Candle Time Guide + Drawings + Entry View */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-[3] overflow-hidden"
        >
          {/* SVG Layer for chart drawings, entry horizontal lines & dashed candle vertical line */}
          <svg
            ref={overlaySvgRef}
            data-testid="chart-overlay-svg"
            width={geometryRef.current.width || 1}
            height={geometryRef.current.height || 1}
            className="absolute inset-0"
          >
            {/* Committed user drawings */}
            {drawings.map((drawing) => {
              const rawPts = drawing.points.map((anchor) => anchorToScreen(anchor));
              if (rawPts.some((pt) => pt === null) || rawPts.length === 0) return null;
              const pts = rawPts as ScreenPoint[];
              return renderDrawingShape(
                drawing.id,
                drawing.type,
                pts,
                drawing.points,
                drawing.color,
                {
                  isSelected: selectedDrawingId === drawing.id,
                  onSelect: () =>
                    setSelectedDrawingId((prev) =>
                      prev === drawing.id ? null : drawing.id
                    ),
                }
              );
            })}

            {/* Live preview of active drawing placement */}
            {previewDrawingSpec &&
              renderDrawingShape(
                'drawing-preview',
                previewDrawingSpec.type,
                previewDrawingSpec.pts,
                previewDrawingSpec.anchors,
                previewDrawingSpec.color,
                { isPreview: true }
              )}

            {/* Vertical dashed guide through live candle column */}
            <line
              ref={candleGuideLineRef}
              style={{ display: 'none' }}
              x1={0}
              x2={0}
              y1={0}
              y2={0}
              stroke={isLightTheme ? 'rgba(100, 116, 139, 0.42)' : 'rgba(226, 232, 240, 0.36)'}
              strokeWidth={1.15}
              strokeDasharray="3 3"
            />

            {/* Vertical dashed line at End of trade when active trade exists */}
            <line
              ref={endGuideLineRef}
              style={{ display: 'none' }}
              x1={0}
              x2={0}
              y1={0}
              y2={0}
              stroke={isLightTheme ? 'rgba(100, 116, 139, 0.32)' : 'rgba(148, 163, 184, 0.25)'}
              strokeWidth={1}
              strokeDasharray="3 3"
            />

            {/* Entry View lines: Pill Chain -> Entry Dot -> Target Expiration Dot */}
            {activeTradesForSymbol.map((trade) => {
              const strokeColor = trade.direction === 'UP' ? '#00c853' : '#ff4757';
              const refs = getOrCreateTradeRefs(trade.id);
              return (
                <g key={`svg-${trade.id}`}>
                  <line
                    ref={(el) => {
                      if (el && !el.dataset.overlayInit) {
                        el.dataset.overlayInit = '1';
                        el.style.display = 'none';
                      }
                      refs.preLine = el;
                    }}
                    x1={0}
                    x2={0}
                    y1={0}
                    y2={0}
                    stroke={strokeColor}
                    strokeWidth={1.25}
                  />
                  <line
                    ref={(el) => {
                      if (el && !el.dataset.overlayInit) {
                        el.dataset.overlayInit = '1';
                        el.style.display = 'none';
                      }
                      refs.vLine = el;
                    }}
                    x1={0}
                    x2={0}
                    y1={0}
                    y2={0}
                    stroke={strokeColor}
                    strokeWidth={1.25}
                  />
                  <line
                    ref={(el) => {
                      if (el && !el.dataset.overlayInit) {
                        el.dataset.overlayInit = '1';
                        el.style.display = 'none';
                      }
                      refs.mainLine = el;
                    }}
                    x1={0}
                    x2={0}
                    y1={0}
                    y2={0}
                    stroke={strokeColor}
                    strokeWidth={1.35}
                  />
                </g>
              );
            })}
          </svg>

          {/* Subtle Visible Swing Peak High & Trough Low Price Pills */}
          <div
            ref={swingHighBoxRef}
            style={{ display: 'none', left: 0, top: 0 }}
            className={`absolute border font-mono tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap will-change-transform ${
              isLightTheme
                ? 'bg-white/95 border-slate-300 text-slate-700'
                : 'bg-[#222938]/90 border-white/[0.06] text-slate-400'
            }`}
          >
            <span ref={swingHighTextRef} />
          </div>

          <div
            ref={swingLowBoxRef}
            style={{ display: 'none', left: 0, top: 0 }}
            className={`absolute border font-mono tabular-nums text-[10px] font-semibold px-1.5 py-0.5 rounded shadow-sm whitespace-nowrap will-change-transform ${
              isLightTheme
                ? 'bg-white/95 border-slate-300 text-slate-700'
                : 'bg-[#222938]/90 border-white/[0.06] text-slate-400'
            }`}
          >
            <span ref={swingLowTextRef} />
          </div>

          {/* Top Beginning / End of trade markers */}
          <div
            ref={beginLabelRef}
            style={{ display: 'none', left: 0 }}
            className={`absolute top-3 text-[10px] font-medium whitespace-nowrap will-change-transform ${
              isLightTheme ? 'text-slate-600' : 'text-slate-400/80'
            }`}
          />
          <div
            ref={endLabelRef}
            style={{ display: 'none', left: 0 }}
            className={`absolute top-3 text-[10px] font-medium whitespace-nowrap will-change-transform ${
              isLightTheme ? 'text-slate-600' : 'text-slate-400/80'
            }`}
          />

          {/* Quotex-style Active Candle Countdown Pill (00:37) */}
          <div
            ref={candleTimerBoxRef}
            data-testid="chart-candle-timer"
            style={{ display: 'none', left: 0, top: 0 }}
            className={`absolute z-[2] border font-mono tabular-nums text-[11px] font-bold px-1.5 py-0.5 rounded-[5px] shadow-md whitespace-nowrap will-change-transform ${
              isLightTheme
                ? 'bg-white/95 border-slate-300 text-slate-900'
                : 'bg-[#272f40]/95 border-white/[0.14] text-white'
            }`}
          >
            <span ref={candleTimerTextRef}>
              {formatCandleCountdown(
                getCandleRemainingSeconds(
                  latestBar?.time ?? null,
                  intervalSeconds,
                  Date.now() + clockOffsetMs
                )
              )}
            </span>
          </div>

          {/* Quotex-style Horizontal Entry View Pills + Entry & Expiration Dots */}
          {activeTradesForSymbol.map((trade) => {
            const isUp = trade.direction === 'UP';
            const pillColor = isUp ? '#00c853' : '#ff4757';
            const pillLabel = formatEntryPillAmount(trade.amount);
            const refs = getOrCreateTradeRefs(trade.id);
            return (
              <React.Fragment key={trade.id}>
                <div
                  ref={(el) => {
                    if (el && !el.dataset.overlayInit) {
                      el.dataset.overlayInit = '1';
                      el.style.display = 'none';
                    }
                    refs.pill = el;
                  }}
                  data-testid={`chart-entry-marker-${trade.id}`}
                  style={{
                    left: 0,
                    top: 0,
                    backgroundColor: pillColor,
                  }}
                  className="absolute h-[22px] inline-flex items-center gap-1 rounded-full pl-1 pr-2 text-white shadow-md whitespace-nowrap will-change-transform"
                >
                  <span className="w-3.5 h-3.5 rounded-full bg-white/85 flex items-center justify-center shrink-0">
                    {isUp ? (
                      <ArrowUp className="w-2.5 h-2.5 stroke-[3] text-[#00c853]" aria-hidden="true" />
                    ) : (
                      <ArrowDown className="w-2.5 h-2.5 stroke-[3] text-[#ff4757]" aria-hidden="true" />
                    )}
                  </span>
                  <span className="text-[11px] font-bold font-mono tabular-nums leading-none">
                    {pillLabel}
                  </span>
                </div>

                <div
                  ref={(el) => {
                    if (el && !el.dataset.overlayInit) {
                      el.dataset.overlayInit = '1';
                      el.style.display = 'none';
                    }
                    refs.dotStart = el;
                  }}
                  style={{
                    left: 0,
                    top: 0,
                    borderColor: pillColor,
                  }}
                  className="absolute w-2 h-2 rounded-full bg-white border-[1.75px] shadow will-change-transform"
                />

                <div
                  ref={(el) => {
                    if (el && !el.dataset.overlayInit) {
                      el.dataset.overlayInit = '1';
                      el.style.display = 'none';
                    }
                    refs.dotEnd = el;
                  }}
                  style={{
                    left: 0,
                    top: 0,
                    borderColor: pillColor,
                  }}
                  className="absolute w-2 h-2 rounded-full bg-white border-[1.75px] shadow will-change-transform"
                />
              </React.Fragment>
            );
          })}
        </div>

        {isScrolledBack && !isLoading && (
          <button
            type="button"
            onClick={handleResetView}
            data-testid="chart-jump-live"
            className={`absolute right-20 bottom-9 z-[5] px-2.5 py-1 rounded-md border text-[11px] font-mono font-semibold shadow-lg cursor-pointer transition-colors ${
              isLightTheme
                ? 'bg-white/95 hover:bg-slate-100 border-slate-300 text-slate-800'
                : 'bg-[#18212d]/95 hover:bg-[#212d3d] border-white/[0.12] text-slate-100'
            }`}
          >
            Live ▸
          </button>
        )}

        {isOtcPaused && (
          <div className="absolute top-3 right-20 z-10 bg-[#ff1744]/18 border border-[#ff1744]/40 text-[#ff8fa3] text-xs font-semibold px-3 py-1.5 rounded-lg">
            {currentAsset.pair} is currently paused by admin.
          </div>
        )}

        {isRealWeekendClosed && !showOfficialTvWidget && (
          <div
            data-testid="real-market-weekend-banner"
            className="absolute top-3 right-20 z-10 flex items-center gap-2.5 bg-rose-500/18 border border-rose-400/40 text-rose-200 text-xs font-semibold px-3 py-1.5 rounded-lg shadow-lg"
          >
            <span>Market Closed (Weekend) — Switch to OTC</span>
            <button
              type="button"
              onClick={() => onSelectSymbol('EURUSD_OTC')}
              className="px-2 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 text-amber-200 font-bold cursor-pointer"
            >
              Switch to OTC
            </button>
          </div>
        )}

        {isLoading && !showOfficialTvWidget && (
          <div className="absolute inset-0 flex items-center justify-center bg-[#090d12]/80 z-10">
            <div className="text-xs font-medium text-slate-300">
              Loading {currentAsset.pair} market data...
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
