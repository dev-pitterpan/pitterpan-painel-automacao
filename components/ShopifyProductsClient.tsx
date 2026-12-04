"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Archive,
  ArchiveRestore,
  Check,
  Copy,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Columns3,
  EyeOff,
  Layers3,
  LoaderCircle,
  MoreHorizontal,
  Package,
  PackageSearch,
  Pause,
  Plus,
  RefreshCcw,
  Search,
  Store,
  Tag,
  Trash2,
  X,
} from "lucide-react";
import type { UpdatedProduct } from "@/components/ProductDetailsDrawer";
import { useAutomationProgress } from "@/components/AutomationProgressProvider";
import {
  productRowKey,
  useProductPanel,
} from "@/components/ProductPanelProvider";
import { setCachedProductImage } from "@/components/ProductThumbnail";
import { invalidateProductDetails } from "@/components/ProductDetailsCache";
import type { ShopifyCatalogProduct } from "@/lib/auth";
import type { HistoryRow } from "@/lib/types";
import {
  NotificationCenter,
  type NotificationItem,
} from "@/components/NotificationCenter";
import { SkuNotFoundModal } from "@/components/SkuNotFoundModal";
import { DeleteProductsModal } from "@/components/DeleteProductsModal";
import { missingSkuTerms, multipleSkuTerms } from "@/lib/search";

type Facets = {
  vendors: string[];
  productTypes: string[];
  statuses: string[];
  tags: string[];
  collections: string[];
};
type CatalogResponse = {
  products: ShopifyCatalogProduct[];
  page: number;
  perPage: number;
  total: number;
  totalPages: number;
  facets?: Facets;
  permissions?: { canEditProducts: boolean };
  processingHistoryBySku?: Record<string, HistoryRow>;
  error?: string;
};
type CatalogEnrichmentResponse = {
  salesChannelCounts?: Record<string, number>;
  processingHistoryBySku?: Record<string, HistoryRow>;
};
type FilterKey = "vendor" | "tag" | "status" | "productType" | "collection";
type BulkAction = "archive" | "unarchive" | "unpublish" | "delete";
type ChannelBulkAction = "publish" | "unpublish";
type DiscontinuedDeleteResult = {
  shopifyId: string;
  title: string;
  eligible: boolean;
  deleted: boolean;
  reason?: string;
  error?: string;
};
type SalesChannel = { id: string; name: string };
const filterLabels: Record<FilterKey, string> = {
  vendor: "Fabricante",
  tag: "Tag",
  status: "Status",
  productType: "Tipo de produto",
  collection: "Coleção",
};
const statusLabel: Record<string, string> = {
  ACTIVE: "Ativo",
  DRAFT: "Rascunho",
  ARCHIVED: "Arquivado",
  UNLISTED: "Não listado",
};
const winthorStatusLabel: Record<string, string> = {
  ATIVO: "Ativo",
  FORA_DE_LINHA: "Fora de linha",
  PENDENTE: "Aguardando sincronização",
};

function toHistoryRow(
  product: ShopifyCatalogProduct,
  processingHistory?: HistoryRow,
): HistoryRow {
  if (processingHistory) {
    return {
      ...processingHistory,
      shopifyId: product.shopifyId,
      marca: product.vendor || processingHistory.marca,
      tipoProduto: product.productType,
      tituloDepois: product.title || processingHistory.tituloDepois,
      tagsDepois: product.tags.join(", "),
      colecoesDepois: product.collections.join(", "),
    };
  }
  return {
    dataHora: product.shopifyUpdatedAt
      ? new Date(product.shopifyUpdatedAt).toLocaleString("pt-BR")
      : "-",
    sku: product.sku,
    marca: product.vendor,
    tituloAntes: product.title,
    tituloDepois: product.title,
    tagsAntes: product.tags.join(", "),
    tagsDepois: product.tags.join(", "),
    colecoesAntes: product.collections.join(", "),
    colecoesDepois: product.collections.join(", "),
    tituloAlterado: false,
    tagsAlteradas: false,
    colecoesAlteradas: false,
    descricaoGerada: false,
    status: product.status === "ACTIVE" ? "Sucesso" : product.status,
  };
}

function FilterPicker({
  facets,
  filters,
  onChange,
  onRemove,
}: {
  facets?: Facets;
  filters: Partial<Record<FilterKey, string>>;
  onChange: (key: FilterKey, value: string) => void;
  onRemove: (key: FilterKey) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<FilterKey | null>(null);
  const [search, setSearch] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) {
        setOpen(false);
        setKind(null);
      }
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  const options =
    kind === "vendor"
      ? facets?.vendors
      : kind === "tag"
        ? facets?.tags
        : kind === "status"
          ? facets?.statuses
          : kind === "productType"
            ? facets?.productTypes
            : kind === "collection"
              ? facets?.collections
              : [];
  const visible = (options || []).filter((value) =>
    value
      .toLocaleLowerCase("pt-BR")
      .includes(search.toLocaleLowerCase("pt-BR")),
  );
  const selectOption = (value: string) => {
    if (!kind) return;
    if (filters[kind] === value) onRemove(kind);
    else onChange(kind, value);
    setOpen(false);
    setKind(null);
    setSearch("");
  };
  return (
    <div className="catalog-filter-picker" ref={ref}>
      <button
        className="catalog-add-filter"
        type="button"
        onClick={() => {
          setOpen((value) => !value);
          setKind(null);
          setSearch("");
        }}
      >
        <Plus size={14} /> Adicionar filtro
      </button>
      {open && (
        <div className="catalog-filter-popover">
          {!kind ? (
            (Object.keys(filterLabels) as FilterKey[]).map((key) => (
              <button type="button" key={key} onClick={() => setKind(key)}>
                {filterLabels[key]}
                <ChevronRight size={14} />
              </button>
            ))
          ) : (
            <>
              <div className="catalog-filter-popover-head">
                <button
                  type="button"
                  onClick={() => {
                    setKind(null);
                    setSearch("");
                  }}
                >
                  <ChevronLeft size={15} />
                </button>
                <strong>{filterLabels[kind]}</strong>
              </div>
              <label className="catalog-filter-option-search">
                <Search size={14} />
                <input
                  autoFocus
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key !== "Enter") return;
                    event.preventDefault();
                    if (visible[0]) selectOption(visible[0]);
                  }}
                  placeholder={`Pesquisar ${filterLabels[kind].toLowerCase()}`}
                />
              </label>
              <div className="catalog-filter-options">
                {visible.map((value) => (
                  <button
                    type="button"
                    key={value}
                    onClick={() => selectOption(value)}
                  >
                    <span
                      className={`catalog-filter-checkbox ${filters[kind] === value ? "is-checked" : ""}`}
                    >
                      {filters[kind] === value && <Check size={12} />}
                    </span>
                    {kind === "status" ? statusLabel[value] || value : value}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function StockSelect<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const current = options.find((option) => option.value === value);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOutside);
    return () => document.removeEventListener("pointerdown", closeOutside);
  }, [open]);

  return (
    <div className="catalog-stock-select" ref={rootRef}>
      <span className="catalog-stock-select-label">{label}</span>
      <button
        type="button"
        className="catalog-stock-select-trigger"
        aria-label={`${label}: ${current?.label || value}`}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((previous) => !previous)}
        onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
      >
        <span>{current?.label || value}</span>
        <ChevronDown size={14} aria-hidden="true" />
      </button>
      {open && (
        <div className="catalog-stock-select-menu" role="listbox" aria-label={label}>
          {options.map((option) => (
            <button
              key={option.value}
              type="button"
              role="option"
              aria-selected={option.value === value}
              className={option.value === value ? "is-selected" : undefined}
              onClick={() => { onChange(option.value); setOpen(false); }}
              onKeyDown={(event) => { if (event.key === "Escape") setOpen(false); }}
            >
              <span>{option.label}</span>
              {option.value === value && <Check size={14} aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

export function ShopifyProductsClient({
  winthorOnly = false,
  recentOnly = false,
}: {
  winthorOnly?: boolean;
  recentOnly?: boolean;
}) {
  const { activeProductKey, openProduct } = useProductPanel();
  const automationProgress = useAutomationProgress();
  const [data, setData] = useState<CatalogResponse | null>(null);
  const [facets, setFacets] = useState<Facets>();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastRefreshAt, setLastRefreshAt] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [missingSkus, setMissingSkus] = useState<string[]>([]);
  const [filters, setFilters] = useState<Partial<Record<FilterKey, string>>>(
    {},
  );
  const [sort, setSort] = useState<"updated" | "created" | "title">(
    recentOnly ? "created" : "updated",
  );
  const [createdWithinDays, setCreatedWithinDays] = useState(30);
  const [branch, setBranch] = useState<"1" | "3" | "4">("3");
  const [stockView, setStockView] = useState<"available" | "blocked" | "both">("available");
  const [stockFilter, setStockFilter] = useState<"all" | "zero" | "positive" | "blocked">("all");
  const [page, setPage] = useState(1);
  const [selectedProducts, setSelectedProducts] = useState<
    Record<string, ShopifyCatalogProduct>
  >({});
  const [automationRunning, setAutomationRunning] = useState(false);
  const [automationPickerOpen, setAutomationPickerOpen] = useState(false);
  const [chatgptModalOpen, setChatgptModalOpen] = useState(false);
  const [chatgptCopyStatus, setChatgptCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const chatgptTextRef = useRef<HTMLTextAreaElement>(null);
  const [weightModalOpen, setWeightModalOpen] = useState(false);
  const [weightInput, setWeightInput] = useState("");
  const [weightUnit, setWeightUnit] = useState<"g" | "kg">("g");
  const [weightRunning, setWeightRunning] = useState(false);
  const [weightProgress, setWeightProgress] = useState(0);
  const [weightError, setWeightError] = useState("");
  const [discontinuedModalOpen, setDiscontinuedModalOpen] = useState(false);
  const [discontinuedChecking, setDiscontinuedChecking] = useState(false);
  const [discontinuedRunning, setDiscontinuedRunning] = useState(false);
  const [discontinuedProgress, setDiscontinuedProgress] = useState(0);
  const [discontinuedResults, setDiscontinuedResults] = useState<DiscontinuedDeleteResult[]>([]);
  const [discontinuedError, setDiscontinuedError] = useState("");
  const [discontinuedSelection, setDiscontinuedSelection] = useState<ShopifyCatalogProduct[]>([]);
  const [bulkActionRunning, setBulkActionRunning] = useState<BulkAction | null>(
    null,
  );
  const [deleteConfirmationOpen, setDeleteConfirmationOpen] = useState(false);
  const [automationMessage, setAutomationMessage] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [channelBulkAction, setChannelBulkAction] =
    useState<ChannelBulkAction | null>(null);
  const [salesChannels, setSalesChannels] = useState<SalesChannel[]>([]);
  const [selectedChannelIds, setSelectedChannelIds] = useState<string[]>([]);
  const [channelSearch, setChannelSearch] = useState("");
  const [channelsLoading, setChannelsLoading] = useState(false);
  const [channelsSaving, setChannelsSaving] = useState(false);
  const [channelsError, setChannelsError] = useState("");
  const refreshInProgress = useRef(false);
  const loadRequestId = useRef(0);
  const facetsLoaded = useRef(false);

  const addNotification = useCallback(
    (tone: NotificationItem["tone"], message: string) => {
      setNotifications((current) =>
        [
          {
            id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
            tone,
            message,
            createdAt: new Date().toLocaleTimeString("pt-BR", {
              hour: "2-digit",
              minute: "2-digit",
            }),
          },
          ...current,
        ].slice(0, 20),
      );
    },
    [],
  );

  const load = useCallback(
    async (background = false, notify = false) => {
      if (background && refreshInProgress.current) return;
      const requestId = ++loadRequestId.current;
      if (background) {
        refreshInProgress.current = true;
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");
      try {
        const skuTerms = multipleSkuTerms(query);
        const params = new URLSearchParams({
          page: String(page),
          perPage: skuTerms.length ? "500" : "50",
          sort,
          facets: facetsLoaded.current ? "0" : "1",
          branch,
          stockView,
          stockFilter,
        });
        if (query) params.set("q", query);
        if (winthorOnly) params.set("winthorStatus", "FORA_DE_LINHA");
        if (recentOnly) params.set("createdWithinDays", String(createdWithinDays));
        Object.entries(filters).forEach(([key, value]) => {
          if (value) params.set(key, value);
        });
        const response = await fetch(`/api/shopify-products?${params}`, {
          cache: "no-store",
        });
        const result = (await response.json()) as CatalogResponse;
        if (!response.ok)
          throw new Error(
            result.error || "Não foi possível carregar o catálogo.",
          );
        if (requestId !== loadRequestId.current) return;
        result.products.forEach((product) => {
          if (!product.sku || !product.imageUrl) return;
          setCachedProductImage(
            product.sku,
            { url: product.imageUrl, alt: product.imageAlt || product.title },
            product.title,
          );
        });
        setData(result);
        void fetch("/api/shopify-products/enrichment", {
          method: "POST",
          cache: "no-store",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            products: result.products.map((product) => ({
              shopifyId: product.shopifyId,
              sku: product.sku,
              title: product.title,
            })),
          }),
        })
          .then(async (enrichmentResponse) => {
            if (!enrichmentResponse.ok) return null;
            return (await enrichmentResponse.json()) as CatalogEnrichmentResponse;
          })
          .then((enrichment) => {
            if (!enrichment || requestId !== loadRequestId.current) return;
            const counts = enrichment.salesChannelCounts || {};
            setData((current) =>
              current
                ? {
                    ...current,
                    products: current.products.map((product) => ({
                      ...product,
                      salesChannelsCount:
                        counts[product.shopifyId] ?? product.salesChannelsCount,
                    })),
                    processingHistoryBySku: {
                      ...(current.processingHistoryBySku || {}),
                      ...(enrichment.processingHistoryBySku || {}),
                    },
                  }
                : current,
            );
          })
          .catch(() => {
            // A navegação principal continua disponível sem os complementos.
          });
        if (!background) {
          setMissingSkus(
            missingSkuTerms(
              query,
              result.products.flatMap((product) => [
                product.sku,
                ...product.variants.map((variant) => variant.sku),
              ]),
            ),
          );
        }
        setLastRefreshAt(new Date().toISOString());
        if (result.facets) {
          facetsLoaded.current = true;
          setFacets(result.facets);
        }
        if (notify)
          addNotification("success", "Catálogo atualizado com sucesso.");
      } catch (cause) {
        if (requestId !== loadRequestId.current) return;
        const message =
          cause instanceof Error
            ? cause.message
            : "Erro ao carregar o catálogo.";
        setError(message);
        if (notify) addNotification("error", message);
      } finally {
        if (background) {
          refreshInProgress.current = false;
          setRefreshing(false);
        }
        // Uma atualização em segundo plano pode assumir a requisição ativa
        // depois que a página já mudou. A requisição mais recente sempre
        // encerra também o indicador da paginação.
        if (requestId === loadRequestId.current) {
          setLoading(false);
        }
      }
    },
    [addNotification, branch, createdWithinDays, filters, page, query, recentOnly, sort, stockFilter, stockView, winthorOnly],
  );
  useEffect(() => void load(), [load]);
  useEffect(() => setSelectedProducts({}), [filters, query, sort, branch, stockFilter]);
  const visibleMissingSkus = useMemo(() => {
    const found = new Set(
      (data?.products || [])
        .flatMap((product) => [
          product.sku,
          ...product.variants.map((variant) => variant.sku),
        ])
        .map((sku) =>
          String(sku || "")
            .trim()
            .toLocaleLowerCase("pt-BR"),
        ),
    );
    return missingSkus.filter(
      (sku) => !found.has(sku.trim().toLocaleLowerCase("pt-BR")),
    );
  }, [data, missingSkus]);
  const setFilter = (key: FilterKey, value: string) => {
    setFilters((current) => ({ ...current, [key]: value }));
    setPage(1);
  };
  const removeFilter = (key: FilterKey) => {
    setFilters((current) => {
      const next = { ...current };
      delete next[key];
      return next;
    });
    setPage(1);
  };
  const updateProduct = (productId: string, updated: UpdatedProduct) => {
    setData((current) =>
      current
        ? {
            ...current,
            products: current.products.map((product) =>
              product.shopifyId === productId
                ? {
                    ...product,
                    title: updated.title,
                    status: updated.status,
                    tags: updated.tags,
                    collections: updated.collections,
                  }
                : product,
            ),
          }
        : current,
    );
  };
  const historyForProduct = (product: ShopifyCatalogProduct) =>
    data?.processingHistoryBySku?.[
      product.sku.trim().toLocaleLowerCase("pt-BR")
    ];
  const productHistoryRow = (product: ShopifyCatalogProduct) =>
    toHistoryRow(product, historyForProduct(product));
  const openProductDetails = (product: ShopifyCatalogProduct) =>
    openProduct(
      productHistoryRow(product),
      Boolean(data?.permissions?.canEditProducts),
      (_, updated) => updateProduct(product.shopifyId, updated),
    );
  const selectedIds = Object.keys(selectedProducts);
  const selectedProductsList = Object.values(selectedProducts);
  const chatgptAutomationText = [
    "Edite diretamente no sistema os produtos abaixo. Ajuste título, descrição, tags e coleções conforme as regras combinadas e confirme o resultado depois de aplicar:",
    "",
    ...selectedProductsList.map((product, index) =>
      `${index + 1}. SKU: ${product.sku?.trim() || "não informado"} | Produto: ${product.title?.trim() || "sem nome"}`,
    ),
  ].join("\n");
  const openChatgptAutomation = () => {
    if (!selectedIds.length) return;
    setAutomationPickerOpen(false);
    setChatgptCopyStatus("idle");
    setChatgptModalOpen(true);
  };
  const copyChatgptAutomation = async () => {
    try {
      await navigator.clipboard.writeText(chatgptAutomationText);
      setChatgptCopyStatus("copied");
    } catch {
      chatgptTextRef.current?.focus();
      chatgptTextRef.current?.select();
      setChatgptCopyStatus("error");
    }
  };
  const visibleIds = data?.products.map((product) => product.shopifyId) || [];
  const allVisibleSelected =
    visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
  const someVisibleSelected = visibleIds.some((id) => selectedIds.includes(id));
  const toggleAllVisible = () =>
    setSelectedProducts((current) => {
      const next = { ...current };
      if (allVisibleSelected) {
        visibleIds.forEach((id) => delete next[id]);
      } else {
        data?.products.forEach((product) => {
          next[product.shopifyId] = product;
        });
      }
      return next;
    });
  const toggleSelected = (product: ShopifyCatalogProduct) =>
    setSelectedProducts((current) => {
      const next = { ...current };
      if (next[product.shopifyId]) delete next[product.shopifyId];
      else next[product.shopifyId] = product;
      return next;
    });
  const runSelectedAutomation = async () => {
    if (automationRunning || weightRunning || bulkActionRunning || !selectedIds.length) return;

    setAutomationPickerOpen(false);

    setAutomationRunning(true);
    setAutomationMessage(null);
    automationProgress.start(selectedProductsList.length);

    let successes = 0;
    let failures = 0;
    const failureMessages: string[] = [];

    const enqueueProduct = async (product: ShopifyCatalogProduct) => {
      if (!product.sku)
        return {
          ok: false as const,
          error: `${product.title}: produto sem SKU.`,
        };

      try {
        const response = await fetch("/api/n8n/product-automation", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sku: product.sku,
            titulo: product.title,
            shopifyProductId: product.shopifyId,
          }),
        });

        const result = await response.json().catch(() => null);
        if (!response.ok || !result?.ok)
          throw new Error(result?.error || "Falha ao iniciar automação.");

        return {
          ok: true as const,
          requestId: String(result.requestId),
          title: product.title,
        };
      } catch (cause) {
        return {
          ok: false as const,
          error: `${product.title}: ${
            cause instanceof Error
              ? cause.message
              : "Falha ao iniciar automação."
          }`,
        };
      }
    };

    const waitForProducts = async (
      products: Array<{ requestId: string; title: string }>,
    ) => {
      const pending = new Map(
        products.map(({ requestId, title }) => [requestId, title]),
      );
      const results = new Map<
        string,
        { ok: true } | { ok: false; error: string }
      >();
      let trackingError = "";
      let consecutiveErrors = 0;
      // A fila do n8n pode durar mais de 16 minutos. Só uma resposta concluída
      // pode ser contabilizada como sucesso ou falha.
      const trackingDeadline = Date.now() + 2 * 60 * 60 * 1000;
      while (pending.size && Date.now() < trackingDeadline) {
        await new Promise((resolve) => window.setTimeout(resolve, 10000));
        try {
          const pendingIds = [...pending.keys()];
          for (let offset = 0; offset < pendingIds.length; offset += 1000) {
            const response = await fetch("/api/n8n/product-automation/status", {
              method: "POST",
              cache: "no-store",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ requestIds: pendingIds.slice(offset, offset + 1000) }),
            });
            const body = await response.json().catch(() => null);
            if (!response.ok || !body?.ok)
              throw new Error(
                body?.error || "Não foi possível consultar o status da automação.",
              );
            for (const status of Array.isArray(body.statuses) ? body.statuses : []) {
              const requestId = String(status?.requestId || "");
              if (!pending.has(requestId) || !status?.completed) continue;
              const title = pending.get(requestId) || "Produto";
              const succeeded = status.succeeded !== false;
              pending.delete(requestId);
              automationProgress.productFinished(succeeded);
              results.set(
                requestId,
                succeeded
                  ? { ok: true }
                  : {
                      ok: false,
                      error: `${title}: o processamento terminou com erro.`,
                    },
              );
            }
          }
          consecutiveErrors = 0;
          trackingError = "";
        } catch (cause) {
          trackingError =
            cause instanceof Error
              ? cause.message
              : "Falha ao acompanhar a automação.";
          consecutiveErrors += 1;
          if (consecutiveErrors >= 3) break;
        }
      }
      return {
        results: products.flatMap(({ requestId }) => {
          const result = results.get(requestId);
          return result ? [result] : [];
        }),
        pendingCount: pending.size,
        trackingError,
      };
    };

    const queued: Array<{ requestId: string; title: string }> = [];

    // Enfileira todos rapidamente, limitando apenas o pico de requisições HTTP.
    // O n8n mantém cinco workers e cada worker busca o próximo item ao terminar.
    for (let index = 0; index < selectedProductsList.length; index += 5) {
      const batch = selectedProductsList.slice(index, index + 5);
      const enqueueResults = await Promise.all(batch.map(enqueueProduct));
      for (const result of enqueueResults) {
        if (result.ok)
          queued.push({ requestId: result.requestId, title: result.title });
        else {
          failures += 1;
          failureMessages.push(result.error);
        }
      }
    }

    automationProgress.queueReady(queued.length, failures);

    const completion = await waitForProducts(queued);
    for (const result of completion.results) {
      if (result.ok) successes += 1;
      else {
        failures += 1;
        failureMessages.push(result.error);
      }
    }

    selectedProductsList.forEach((product) =>
      invalidateProductDetails(product.sku, product.title),
    );
    await load(true);

    setAutomationRunning(false);

    if (completion.pendingCount) {
      automationProgress.trackingPaused();
      const message = `${successes} concluídos, ${completion.pendingCount} ainda sem resultado confirmado no n8n${
        failures ? ` e ${failures} com falha confirmada` : ""
      }. ${
        completion.trackingError
          ? `Não foi possível continuar acompanhando: ${completion.trackingError}`
          : "O acompanhamento atingiu o limite de tempo; o processamento pode continuar no n8n."
      }`;
      setAutomationMessage({ tone: "error", text: message });
      addNotification("error", message);
    } else if (!failures) {
      setSelectedProducts({});
      const message = `${successes} ${
        successes === 1 ? "produto processado" : "produtos processados"
      } pela automação em lotes de até 5.`;
      setAutomationMessage({
        tone: "success",
        text: message,
      });
      addNotification("success", message);
    } else {
      const message = `Automação concluída para ${successes}; ${failures} ${
        failures === 1 ? "produto falhou" : "produtos falharam"
      }. ${failureMessages.join(" ")}`;
      setAutomationMessage({
        tone: "error",
        text: message,
      });
      addNotification("error", message);
    }
  };

  const openWeightAutomation = () => {
    if (!selectedIds.length || automationRunning || weightRunning || bulkActionRunning)
      return;
    setAutomationPickerOpen(false);
    setWeightInput("");
    setWeightUnit("g");
    setWeightProgress(0);
    setWeightError("");
    setWeightModalOpen(true);
  };

  const runWeightAutomation = async () => {
    if (weightRunning || automationRunning || bulkActionRunning || !selectedProductsList.length)
      return;
    const input = weightInput.trim().replace(",", ".");
    const weight = Number(input);
    if (!input || !Number.isFinite(weight) || weight < 0 || weight > 1_000_000) {
      setWeightError("Informe um peso válido entre 0 e 1.000.000.");
      return;
    }

    const products = [...selectedProductsList];
    const successfulIds = new Set<string>();
    const failures: string[] = [];
    setWeightRunning(true);
    setWeightProgress(0);
    setWeightError("");
    setAutomationMessage(null);

    try {
      for (let index = 0; index < products.length; index += 5) {
        const batch = products.slice(index, index + 5);
        try {
          const response = await fetch("/api/shopify/product-weight-bulk", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              weight,
              weightUnit,
              products: batch.map(({ shopifyId, title }) => ({ shopifyId, title })),
            }),
          });
          const result = await response.json().catch(() => null);
          if (!response.ok || !result?.ok || !Array.isArray(result.results))
            throw new Error(result?.error || "Não foi possível confirmar este lote.");
          const returnedIds = new Set<string>();
          for (const item of result.results) {
            const shopifyId = String(item?.shopifyId || "");
            if (!batch.some((product) => product.shopifyId === shopifyId)) continue;
            returnedIds.add(shopifyId);
            if (item?.ok) successfulIds.add(shopifyId);
            else failures.push(String(item?.error || `${shopifyId}: falha ao atualizar o peso.`));
          }
          for (const product of batch)
            if (!returnedIds.has(product.shopifyId))
              failures.push(`${product.title}: resultado não confirmado; confira o peso na Shopify antes de repetir.`);
        } catch (cause) {
          const reason = cause instanceof Error ? cause.message : "Falha na comunicação.";
          for (const product of batch)
            failures.push(`${product.title}: ${reason} Confira o peso na Shopify antes de repetir.`);
        }
        setWeightProgress(Math.min(index + batch.length, products.length));
      }

      if (successfulIds.size) {
        setData((current) =>
          current
            ? {
                ...current,
                products: current.products.map((product) =>
                  successfulIds.has(product.shopifyId)
                    ? { ...product, weight, weightUnit }
                    : product,
                ),
              }
            : current,
        );
        setSelectedProducts((current) => {
          const next = { ...current };
          for (const id of successfulIds) delete next[id];
          return next;
        });
        for (const product of products)
          if (successfulIds.has(product.shopifyId))
            invalidateProductDetails(product.sku, product.title);
      }

      const summary = `${successfulIds.size} de ${products.length} ${
        products.length === 1 ? "produto atualizado" : "produtos atualizados"
      } com o peso de ${weight.toLocaleString("pt-BR")} ${weightUnit} na Shopify.`;
      if (failures.length) {
        const message = `${summary} ${failures.length} ${
          failures.length === 1 ? "produto não foi concluído ou confirmado" : "produtos não foram concluídos ou confirmados"
        }: ${failures.slice(0, 5).join(" ")}`;
        setWeightError(message);
        setAutomationMessage({ tone: "error", text: message });
        addNotification("error", message);
      } else {
        setWeightModalOpen(false);
        setAutomationMessage({ tone: "success", text: summary });
        addNotification("success", summary);
      }
    } finally {
      setWeightRunning(false);
    }
  };

  const inspectDiscontinuedSelection = async (
    products: ShopifyCatalogProduct[],
    mode: "preview" | "execute",
  ) => {
    const results: DiscontinuedDeleteResult[] = [];
    for (let index = 0; index < products.length; index += 5) {
      const batch = products.slice(index, index + 5);
      const response = await fetch("/api/shopify/discontinued-delete", {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode,
          products: batch.map(({ shopifyId, title }) => ({ shopifyId, title })),
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok || !body?.ok || !Array.isArray(body.results) || body.results.length !== batch.length)
        throw new Error(body?.error || "Não foi possível confirmar a situação dos produtos.");
      results.push(...body.results);
      setDiscontinuedProgress(Math.min(index + batch.length, products.length));
    }
    return results;
  };

  const openDiscontinuedAutomation = async () => {
    if (!selectedProductsList.length || automationRunning || weightRunning || bulkActionRunning) return;
    const products = [...selectedProductsList];
    setAutomationPickerOpen(false);
    setDiscontinuedSelection(products);
    setDiscontinuedResults([]);
    setDiscontinuedError("");
    setDiscontinuedProgress(0);
    setDiscontinuedModalOpen(true);
    setDiscontinuedChecking(true);
    try {
      setDiscontinuedResults(await inspectDiscontinuedSelection(products, "preview"));
    } catch (cause) {
      setDiscontinuedError(cause instanceof Error ? cause.message : "Falha na conferência.");
    } finally {
      setDiscontinuedChecking(false);
    }
  };

  const runDiscontinuedAutomation = async () => {
    if (discontinuedRunning || discontinuedChecking || discontinuedError || !discontinuedResults.length) return;
    const eligibleIds = new Set(discontinuedResults.filter((result) => result.eligible && !result.deleted).map((result) => result.shopifyId));
    const products = discontinuedSelection.filter((product) => eligibleIds.has(product.shopifyId));
    if (!products.length) return;
    setDiscontinuedRunning(true);
    setDiscontinuedProgress(0);
    setDiscontinuedError("");
    try {
      const results: DiscontinuedDeleteResult[] = [];
      for (let index = 0; index < products.length; index += 5) {
        const batch = products.slice(index, index + 5);
        try {
          results.push(...await inspectDiscontinuedSelection(batch, "execute"));
        } catch (cause) {
          const error = cause instanceof Error ? cause.message : "Falha na comunicação.";
          results.push(...batch.map(({ shopifyId, title }) => ({
            shopifyId,
            title,
            eligible: false,
            deleted: false,
            error: `${error} Confira na Shopify antes de tentar novamente.`,
          })));
        }
        setDiscontinuedProgress(Math.min(index + batch.length, products.length));
      }
      const deletedIds = new Set(results.filter((result) => result.deleted).map((result) => result.shopifyId));
      setDiscontinuedResults((current) => current.map((item) => results.find((result) => result.shopifyId === item.shopifyId) || item));
      if (deletedIds.size) {
        setSelectedProducts((current) => {
          const next = { ...current };
          for (const id of deletedIds) delete next[id];
          return next;
        });
      }
      await load(true);
      const skipped = results.filter((result) => !result.deleted);
      const message = `${deletedIds.size} ${deletedIds.size === 1 ? "produto excluído" : "produtos excluídos"} da Shopify. ${skipped.length} ${skipped.length === 1 ? "produto mantido" : "produtos mantidos"} após nova conferência.`;
      setAutomationMessage({ tone: skipped.some((item) => item.error) ? "error" : "success", text: message });
      addNotification(skipped.some((item) => item.error) ? "error" : "success", message);
    } catch (cause) {
      setDiscontinuedError(cause instanceof Error ? cause.message : "Falha na exclusão.");
      await load(true);
    } finally {
      setDiscontinuedRunning(false);
    }
  };

  const runBulkAction = async (action: BulkAction, confirmed = false) => {
    if (automationRunning || bulkActionRunning || !selectedProductsList.length)
      return;

    const count = selectedProductsList.length;
    const plural = count === 1 ? "produto" : "produtos";
    if (action === "delete" && !confirmed) {
      setDeleteConfirmationOpen(true);
      return;
    } else if (action !== "delete") {
      const message =
        action === "archive"
          ? `Arquivar ${count} ${plural} no Shopify?`
          : action === "unarchive"
            ? `Desarquivar ${count} ${plural} no Shopify? Os produtos ficarão como rascunho.`
            : `Remover ${count} ${plural} de todos os canais de venda?`;
      if (!window.confirm(message)) return;
    }

    setBulkActionRunning(action);
    setAutomationMessage(null);
    try {
      const response = await fetch("/api/shopify/product-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          products: selectedProductsList.map((product) => ({
            shopifyId: product.shopifyId,
            sku: product.sku,
            title: product.title,
          })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok)
        throw new Error(result?.error || "Não foi possível concluir a ação.");

      setSelectedProducts({});
      const message =
        result.message ||
        `${count} ${plural} ${count === 1 ? "foi atualizado" : "foram atualizados"} no Shopify.`;
      setAutomationMessage({
        tone: "success",
        text: message,
      });
      addNotification("success", message);
      await load();
    } catch (cause) {
      const message =
        cause instanceof Error
          ? cause.message
          : "Não foi possível concluir a ação.";
      setAutomationMessage({
        tone: "error",
        text: message,
      });
      addNotification("error", message);
      if (action === "unarchive" || action === "delete") await load();
    } finally {
      setBulkActionRunning(null);
    }
  };

  const openChannelBulkModal = async (action: ChannelBulkAction) => {
    if (!selectedIds.length || channelsSaving) return;
    setChannelBulkAction(action);
    setSelectedChannelIds([]);
    setChannelSearch("");
    setChannelsError("");
    setChannelsLoading(true);
    try {
      const response = await fetch("/api/shopify/product-bulk", {
        cache: "no-store",
      });
      const result = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(
          result?.error || "Não foi possível carregar os canais de venda.",
        );
      setSalesChannels(Array.isArray(result?.channels) ? result.channels : []);
    } catch (cause) {
      setChannelsError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível carregar os canais de venda.",
      );
    } finally {
      setChannelsLoading(false);
    }
  };

  const runChannelBulkAction = async () => {
    if (
      !channelBulkAction ||
      !selectedChannelIds.length ||
      channelsSaving ||
      !selectedProductsList.length
    )
      return;
    setChannelsSaving(true);
    setChannelsError("");
    try {
      const response = await fetch("/api/shopify/product-bulk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action:
            channelBulkAction === "publish"
              ? "publish_channels"
              : "unpublish_channels",
          publicationIds: selectedChannelIds,
          products: selectedProductsList.map((product) => ({
            shopifyId: product.shopifyId,
            sku: product.sku,
            title: product.title,
          })),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok || !result?.ok)
        throw new Error(result?.error || "Não foi possível concluir a ação.");
      setChannelBulkAction(null);
      setSelectedProducts({});
      setAutomationMessage({ tone: "success", text: result.message });
      addNotification("success", result.message);
      await load();
    } catch (cause) {
      setChannelsError(
        cause instanceof Error
          ? cause.message
          : "Não foi possível concluir a ação.",
      );
    } finally {
      setChannelsSaving(false);
    }
  };

  const visibleSalesChannels = salesChannels.filter((channel) =>
    channel.name
      .toLocaleLowerCase("pt-BR")
      .includes(channelSearch.toLocaleLowerCase("pt-BR")),
  );
  const allVisibleChannelsSelected =
    visibleSalesChannels.length > 0 &&
    visibleSalesChannels.every((channel) =>
      selectedChannelIds.includes(channel.id),
    );
  const discontinuedEligibleCount = discontinuedResults.filter((item) => item.eligible && !item.deleted).length;
  const discontinuedDeletedCount = discontinuedResults.filter((item) => item.deleted).length;
  const discontinuedKeptCount = discontinuedResults.filter((item) => !item.eligible).length;

  return (
    <>
      <div className="page-head dashboard-title-row">
        <div>
          <h1 className="page-title">
            {winthorOnly
              ? "Produtos fora de linha"
              : recentOnly
                ? "Adicionados recentemente"
                : "Produtos"}
          </h1>
          <div className="page-sub">
            {winthorOnly
              ? "Produtos marcados como fora de linha na última sincronização do WinThor."
              : recentOnly
                ? "Produtos criados na Shopify no período selecionado. Dados da última sincronização do catálogo."
              : "Todos os produtos sincronizados do Shopify."}
          </div>
        </div>
      </div>
      <section className="shopify-products-workspace">
        <form
          className="shopify-products-commandbar"
          onSubmit={(event) => {
            event.preventDefault();
            setMissingSkus([]);
            setPage(1);
            setQuery(search.trim());
          }}
        >
          <div className="catalog-status-picker">
            <button type="button">
              <span>
                {filters.status
                  ? statusLabel[filters.status] || filters.status
                  : "Todos"}
              </span>
              <ChevronDown size={14} />
            </button>
            <div className="catalog-status-menu">
              {["", "ACTIVE", "DRAFT", "UNLISTED", "ARCHIVED"].map((value) => (
                <button
                  type="button"
                  key={value || "all"}
                  onClick={() =>
                    value ? setFilter("status", value) : removeFilter("status")
                  }
                >
                  <span>
                    {(filters.status || "") === value && <Check size={13} />}
                  </span>
                  {value ? statusLabel[value] : "Todos"}
                </button>
              ))}
            </div>
          </div>
          <label className="shopify-command-search">
            <Search size={17} />
            <input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Pesquisar"
            />
          </label>
          <FilterPicker
            facets={facets}
            filters={filters}
            onChange={setFilter}
            onRemove={removeFilter}
          />
          <button
            className="catalog-columns-button"
            type="button"
            aria-label="Colunas"
          >
            <Columns3 size={17} />
          </button>
        </form>
        {Object.keys(filters).some(
          (key) => key !== "status" && filters[key as FilterKey],
        ) && (
          <div className="catalog-filter-chips">
            {(Object.entries(filters) as Array<[FilterKey, string]>)
              .filter(([key, value]) => key !== "status" && value)
              .map(([key, value]) => (
                <span key={key}>
                  <b>{filterLabels[key]}:</b> {value}
                  <button
                    type="button"
                    onClick={() => removeFilter(key)}
                    aria-label={`Remover filtro ${filterLabels[key]}`}
                  >
                    <X size={12} />
                  </button>
                </span>
              ))}
          </div>
        )}
        <div
          className={`shopify-products-selectionbar ${selectedIds.length ? "has-selection" : ""}`}
        >
          {selectedIds.length > 0 ? (
            <div className="selected-products-actions">
              <details className="selected-products-menu">
                <summary>
                  {selectedIds.length}{" "}
                  {selectedIds.length === 1 ? "produto" : "produtos"}
                  <ChevronDown size={14} />
                </summary>
                <div>
                  <button type="button" onClick={() => setSelectedProducts({})}>
                    Desmarcar todos
                  </button>
                </div>
              </details>
              <button
                className="run-flow-automation"
                type="button"
                onClick={() => setAutomationPickerOpen(true)}
                disabled={automationRunning || weightRunning || Boolean(bulkActionRunning)}
              >
                {automationRunning || weightRunning ? (
                  <LoaderCircle className="spin" size={17} />
                ) : (
                  <Layers3 size={17} />
                )}
                {automationRunning || weightRunning
                  ? "Rodando automação..."
                  : "Rodar automação"}
              </button>
            </div>
          ) : (
            <span>{(data?.total || 0).toLocaleString("pt-BR")} produtos</span>
          )}
          <div className="shopify-products-table-actions">
            {recentOnly && (
              <label className="catalog-sort-select">
                <span>Período</span>
                <select
                  value={createdWithinDays}
                  onChange={(event) => {
                    setCreatedWithinDays(Number(event.target.value));
                    setPage(1);
                  }}
                >
                  <option value={7}>Últimos 7 dias</option>
                  <option value={30}>Últimos 30 dias</option>
                  <option value={90}>Últimos 90 dias</option>
                </select>
              </label>
            )}
            <label className="catalog-sort-select">
              <span>Ordenar por</span>
              <select
                value={sort}
                onChange={(event) => {
                  setSort(
                    event.target.value === "title"
                      ? "title"
                      : recentOnly
                        ? "created"
                        : "updated",
                  );
                  setPage(1);
                }}
              >
                <option value={recentOnly ? "created" : "updated"}>
                  {recentOnly ? "Adicionados recentemente" : "Mais recentes"}
                </option>
                <option value="title">A–Z</option>
              </select>
            </label>
            <NotificationCenter
              notifications={notifications}
              open={notificationsOpen}
              onOpenChange={setNotificationsOpen}
              onClear={() => setNotifications([])}
              onRemove={(id) =>
                setNotifications((current) =>
                  current.filter((notification) => notification.id !== id),
                )
              }
            />
            <button
              className="catalog-reset-sort"
              type="button"
              onClick={() => void load(true, true)}
              disabled={loading || refreshing}
              title={
                lastRefreshAt
                  ? `Atualizar painel · última atualização às ${new Date(lastRefreshAt).toLocaleTimeString("pt-BR")}`
                  : "Atualizar painel"
              }
              aria-label="Atualizar painel"
            >
              {refreshing ? (
                <LoaderCircle className="spin" size={16} />
              ) : (
                <RefreshCcw size={16} />
              )}
            </button>
            <details className="catalog-bulk-menu">
              <summary aria-label="Mais ações">
                <MoreHorizontal size={18} />
              </summary>
              <div>
                <button
                  type="button"
                  disabled={!selectedIds.length || Boolean(bulkActionRunning)}
                  onClick={() => runBulkAction("archive")}
                >
                  <Archive size={15} />
                  {bulkActionRunning === "archive"
                    ? "Arquivando produtos..."
                    : "Arquivar produtos"}
                </button>
                <button
                  type="button"
                  disabled={
                    !selectedIds.length ||
                    Boolean(bulkActionRunning) ||
                    !selectedProductsList.every(
                      (product) => product.status === "ARCHIVED",
                    )
                  }
                  title={
                    selectedIds.length &&
                    !selectedProductsList.every(
                      (product) => product.status === "ARCHIVED",
                    )
                      ? "Selecione apenas produtos arquivados."
                      : undefined
                  }
                  onClick={() => runBulkAction("unarchive")}
                >
                  <ArchiveRestore size={15} />
                  {bulkActionRunning === "unarchive"
                    ? "Desarquivando produtos..."
                    : "Desarquivar produtos"}
                </button>
                <button
                  type="button"
                  disabled={!selectedIds.length || Boolean(bulkActionRunning)}
                  onClick={() => void openChannelBulkModal("publish")}
                >
                  <Store size={15} />
                  Incluir nos canais de vendas
                </button>
                <button
                  type="button"
                  disabled={!selectedIds.length || Boolean(bulkActionRunning)}
                  onClick={() => void openChannelBulkModal("unpublish")}
                >
                  <EyeOff size={15} />
                  Excluir dos canais de vendas
                </button>
                <hr />
                <button
                  className="is-danger"
                  type="button"
                  disabled={!selectedIds.length || Boolean(bulkActionRunning)}
                  onClick={() => runBulkAction("delete")}
                >
                  <Trash2 size={15} />
                  {bulkActionRunning === "delete"
                    ? "Excluindo produtos..."
                    : "Excluir produtos"}
                </button>
              </div>
            </details>
          </div>
        </div>
        <div className="catalog-stock-controls" aria-label="Consulta de estoque">
          <StockSelect label="Filial" value={branch} options={[{ value: "1", label: "Filial 1" }, { value: "3", label: "Filial 3" }, { value: "4", label: "Filial 4" }]} onChange={(next) => { setData(null); setLoading(true); setBranch(next); setPage(1); }} />
          <StockSelect label="Mostrar" value={stockView} options={[{ value: "available", label: "Estoque atual" }, { value: "blocked", label: "Bloqueado" }, { value: "both", label: "Ambos" }]} onChange={(next) => { setData(null); setLoading(true); setStockView(next); }} />
          <StockSelect label="Quantidade" value={stockFilter} options={[{ value: "all", label: "Todos" }, { value: "zero", label: "Estoque zerado" }, { value: "positive", label: "Com estoque" }, { value: "blocked", label: "Com bloqueio" }]} onChange={(next) => { setData(null); setLoading(true); setStockFilter(next); setPage(1); }} />
        </div>
        {automationMessage && (
          <div
            className={`catalog-automation-message is-${automationMessage.tone}`}
            role="status"
          >
            <span>{automationMessage.text}</span>
            <button
              type="button"
              onClick={() => setAutomationMessage(null)}
              aria-label="Fechar aviso"
            >
              <X size={13} />
            </button>
          </div>
        )}
        {error && data && (
          <div className="catalog-automation-message is-error" role="status">
            <span>{error}</span>
          </div>
        )}
        {loading && !data ? (
          <div className="shopify-catalog-state">
            <LoaderCircle className="spin" size={28} />
            <strong>Carregando produtos</strong>
          </div>
        ) : error && !data ? (
          <div className="shopify-catalog-state is-error">
            <strong>Não foi possível carregar</strong>
            <span>{error}</span>
            <button className="btn" onClick={() => void load()}>
              Tentar novamente
            </button>
          </div>
        ) : !data?.products.length ? (
          <div className="shopify-catalog-state">
            <PackageSearch size={34} />
            <strong>
              {recentOnly
                ? "Nenhum produto adicionado neste período"
                : "Nenhum produto encontrado"}
            </strong>
            <span>
              {recentOnly
                ? "Experimente um período maior ou confira a última sincronização do catálogo."
                : "Altere a pesquisa ou os filtros selecionados."}
            </span>
          </div>
        ) : (
          <div className="shopify-products-table">
            <table>
              <thead>
                <tr>
                  <th className="catalog-row-number-column" scope="col">
                    #
                  </th>
                  <th className="catalog-selection-column">
                    <input
                      ref={(input) => {
                        if (input)
                          input.indeterminate =
                            someVisibleSelected && !allVisibleSelected;
                      }}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleAllVisible}
                      aria-label="Selecionar todos os produtos desta página"
                    />
                  </th>
                  <th>Produto</th>
                  {recentOnly && <th>Adicionado em</th>}
                  <th>Status Shopify</th>
                  <th>Status WinThor</th>
                  {stockView !== "blocked" && <th>Estoque atual · F{branch}</th>}
                  {stockView !== "available" && <th>Bloqueado · F{branch}</th>}
                  <th>SKU</th>
                  <th>Tipo de produto</th>
                  <th>Fabricante</th>
                  <th className="catalog-sales-channels-column">
                    Canais de venda
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.products.map((product, index) => (
                  <tr
                    className={[
                      selectedIds.includes(product.shopifyId)
                        ? "is-selected"
                        : "",
                      activeProductKey ===
                      productRowKey(productHistoryRow(product))
                        ? "is-product-open"
                        : "",
                    ]
                      .filter(Boolean)
                      .join(" ")}
                    key={product.shopifyId}
                    tabIndex={0}
                    role="button"
                    aria-current={
                      activeProductKey ===
                      productRowKey(productHistoryRow(product))
                        ? "true"
                        : undefined
                    }
                    onClick={() => openProductDetails(product)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        openProductDetails(product);
                      }
                    }}
                  >
                    <td className="catalog-row-number-column">
                      {(data.page - 1) * data.perPage + index + 1}
                    </td>
                    <td
                      className="catalog-selection-column"
                      onClick={(event) => event.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(product.shopifyId)}
                        onChange={() => toggleSelected(product)}
                        aria-label={`Selecionar ${product.title}`}
                      />
                    </td>
                    <td>
                      <div className="shopify-product-main">
                        <span className="shopify-product-image">
                          {product.imageUrl ? (
                            <img
                              src={product.imageUrl}
                              alt={product.imageAlt || product.title}
                            />
                          ) : (
                            <PackageSearch size={18} />
                          )}
                        </span>
                        <strong>{product.title}</strong>
                      </div>
                    </td>
                    {recentOnly && (
                      <td>
                        {product.shopifyCreatedAt
                          ? new Date(product.shopifyCreatedAt).toLocaleString(
                              "pt-BR",
                              {
                                timeZone: "America/Sao_Paulo",
                                dateStyle: "short",
                                timeStyle: "short",
                              },
                            )
                          : "—"}
                      </td>
                    )}
                    <td>
                      <span
                        className={`shopify-status shopify-status-${product.status.toLowerCase()}`}
                      >
                        {statusLabel[product.status] || product.status}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`winthor-status winthor-status-${product.winthorStatus.toLowerCase()}`}
                        title={
                          product.winthorDescription ||
                          winthorStatusLabel[product.winthorStatus]
                        }
                      >
                        {winthorStatusLabel[product.winthorStatus] ||
                          product.winthorStatus}
                      </span>
                    </td>
                    {stockView !== "blocked" && (
                      <td className={product.branchStock?.available === 0 ? "is-out-of-stock" : ""}>
                        {product.branchStock?.available == null ? "—" : product.branchStock.available.toLocaleString("pt-BR")}
                      </td>
                    )}
                    {stockView !== "available" && (
                      <td>{product.branchStock?.blocked == null ? "—" : product.branchStock.blocked.toLocaleString("pt-BR")}</td>
                    )}
                    <td>{product.sku || "-"}</td>
                    <td>{product.productType || "-"}</td>
                    <td>{product.vendor || "-"}</td>
                    <td className="catalog-sales-channels-column">
                      {product.salesChannelsCount ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.totalPages > 1 && (
          <div className="shopify-products-pagination">
            <button
              type="button"
              disabled={loading || page <= 1}
              onClick={() => setPage((value) => Math.max(1, value - 1))}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              {loading ? (
                <LoaderCircle
                  className="spin"
                  size={16}
                  aria-label="Carregando página"
                />
              ) : (
                <>
                  {((data.page - 1) * data.perPage + 1).toLocaleString("pt-BR")}
                  –
                  {Math.min(
                    data.page * data.perPage,
                    data.total,
                  ).toLocaleString("pt-BR")}
                </>
              )}
            </span>
            <button
              type="button"
              disabled={loading || page >= data.totalPages}
              onClick={() => setPage((value) => value + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </section>
      <SkuNotFoundModal
        skus={visibleMissingSkus}
        onClose={() => setMissingSkus([])}
      />
      {automationPickerOpen && (
        <div
          className="sales-channel-bulk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="automation-picker-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget)
              setAutomationPickerOpen(false);
          }}
        >
          <section className="sales-channel-bulk-modal automation-choice-modal">
            <header>
              <h2 id="automation-picker-title">Rodar automação</h2>
              <button
                type="button"
                onClick={() => setAutomationPickerOpen(false)}
                aria-label="Fechar"
              >
                <X size={19} />
              </button>
            </header>
            <p className="automation-choice-intro">
              Escolha uma automação para {selectedIds.length}{" "}
              {selectedIds.length === 1 ? "produto selecionado" : "produtos selecionados"}.
              Cada automação é executada separadamente.
            </p>
            <div className="automation-choice-list">
              <button
                type="button"
                onClick={() => void runSelectedAutomation()}
              >
                <img src="/icons/n8n.png" alt="" />
                <span>
                  <strong>Automação de produtos</strong>
                  <small>Executar o fluxo atual no n8n.</small>
                </span>
                <ChevronRight size={18} />
              </button>
              <button type="button" onClick={openChatgptAutomation}>
                <img src="/icons/chatgpt.png" alt="" />
                <span>
                  <strong>Automação com ChatGPT</strong>
                  <small>Copiar os produtos selecionados para enviar nesta conversa.</small>
                </span>
                <ChevronRight size={18} />
              </button>
              <button
                type="button"
                disabled={!data?.permissions?.canEditProducts}
                onClick={openWeightAutomation}
              >
                <Layers3 size={22} />
                <span>
                  <strong>Atualizar peso</strong>
                  <small>Definir o mesmo peso na Shopify para os produtos selecionados.</small>
                </span>
                <ChevronRight size={18} />
              </button>
              <button
                type="button"
                disabled={!data?.permissions?.canEditProducts}
                onClick={() => void openDiscontinuedAutomation()}
              >
                <Trash2 size={22} />
                <span>
                  <strong>Excluir fora de linha sem estoque</strong>
                  <small>Conferir WinThor e Shopify antes de excluir cada produto.</small>
                </span>
                <ChevronRight size={18} />
              </button>
            </div>
            <footer>
              <button
                className="btn"
                type="button"
                onClick={() => setAutomationPickerOpen(false)}
              >
                Cancelar
              </button>
            </footer>
          </section>
        </div>
      )}
      {chatgptModalOpen && (
        <div
          className="sales-channel-bulk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="chatgpt-automation-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setChatgptModalOpen(false);
          }}
        >
          <section className="sales-channel-bulk-modal automation-chatgpt-modal">
            <header>
              <h2 id="chatgpt-automation-title">Automação com ChatGPT</h2>
              <button type="button" onClick={() => setChatgptModalOpen(false)} aria-label="Fechar">
                <X size={19} />
              </button>
            </header>
            <div className="automation-chatgpt-body">
              <p>
                Copie a lista e cole nesta conversa. Ela contém o SKU e o nome dos{" "}
                {selectedIds.length} {selectedIds.length === 1 ? "produto selecionado" : "produtos selecionados"}.
              </p>
              <label htmlFor="chatgpt-automation-text">Texto para copiar</label>
              <textarea
                id="chatgpt-automation-text"
                ref={chatgptTextRef}
                readOnly
                value={chatgptAutomationText}
                onClick={(event) => event.currentTarget.select()}
              />
              {chatgptCopyStatus === "copied" && (
                <p className="automation-chatgpt-feedback" role="status">Lista copiada. Cole-a na conversa com o ChatGPT.</p>
              )}
              {chatgptCopyStatus === "error" && (
                <p className="automation-chatgpt-feedback is-error" role="alert">Não foi possível copiar automaticamente. O texto foi selecionado; use Ctrl+C.</p>
              )}
            </div>
            <footer>
              <button className="btn" type="button" onClick={() => setChatgptModalOpen(false)}>
                Fechar
              </button>
              <button className="btn btn-primary" type="button" onClick={() => void copyChatgptAutomation()}>
                {chatgptCopyStatus === "copied" ? <Check size={16} /> : <Copy size={16} />}
                {chatgptCopyStatus === "copied" ? "Copiado" : "Copiar tudo"}
              </button>
            </footer>
          </section>
        </div>
      )}
      {weightModalOpen && (
        <div
          className="sales-channel-bulk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="weight-bulk-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !weightRunning)
              setWeightModalOpen(false);
          }}
        >
          <form
            className="sales-channel-bulk-modal automation-weight-modal"
            onSubmit={(event) => {
              event.preventDefault();
              void runWeightAutomation();
            }}
          >
            <header>
              <h2 id="weight-bulk-title">Atualizar peso</h2>
              <button
                type="button"
                disabled={weightRunning}
                onClick={() => setWeightModalOpen(false)}
                aria-label="Fechar"
              >
                <X size={19} />
              </button>
            </header>
            <div className="automation-weight-body">
              <p>
                O peso informado será aplicado a todas as variantes dos{" "}
                {selectedIds.length} {selectedIds.length === 1 ? "produto selecionado" : "produtos selecionados"}.
              </p>
              <div className="automation-weight-fields">
                <label>
                  <span>Peso</span>
                  <input
                    autoFocus
                    type="text"
                    inputMode="decimal"
                    value={weightInput}
                    onChange={(event) => setWeightInput(event.target.value)}
                    placeholder="Ex.: 150"
                    disabled={weightRunning}
                    aria-required="true"
                  />
                </label>
                <label>
                  <span>Unidade</span>
                  <select
                    value={weightUnit}
                    onChange={(event) => setWeightUnit(event.target.value === "kg" ? "kg" : "g")}
                    disabled={weightRunning}
                  >
                    <option value="g">Gramas (g)</option>
                    <option value="kg">Quilogramas (kg)</option>
                  </select>
                </label>
              </div>
              {weightRunning && (
                <p className="automation-weight-progress" role="status">
                  <LoaderCircle className="spin" size={16} />
                  Verificados {weightProgress} de {selectedIds.length} produtos...
                </p>
              )}
              {weightError && (
                <p className="sales-channel-bulk-error" role="alert">
                  {weightError}
                </p>
              )}
            </div>
            <footer>
              <button
                className="btn"
                type="button"
                disabled={weightRunning}
                onClick={() => setWeightModalOpen(false)}
              >
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                type="submit"
                disabled={weightRunning || !weightInput.trim() || !selectedIds.length}
              >
                {weightRunning && <LoaderCircle className="spin" size={15} />}
                {weightRunning ? "Atualizando..." : "Atualizar peso"}
              </button>
            </footer>
          </form>
        </div>
      )}
      {discontinuedModalOpen && (
        <div
          className="sales-channel-bulk-backdrop automation-discontinued-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="discontinued-delete-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !discontinuedRunning && !discontinuedChecking)
              setDiscontinuedModalOpen(false);
          }}
        >
          <section className="sales-channel-bulk-modal automation-discontinued-modal">
            <div className="automation-discontinued-hero" aria-hidden="true">
              <span className="automation-discontinued-spark spark-one" />
              <span className="automation-discontinued-spark spark-two" />
              <span className="automation-discontinued-spark spark-three" />
              <span className="automation-discontinued-spark spark-four" />
              <span className="automation-discontinued-icon"><Package size={66} strokeWidth={1.7} /><Trash2 size={32} strokeWidth={2.2} /></span>
            </div>
            <header className="automation-discontinued-heading">
              <h2 id="discontinued-delete-title">Exclusão de produtos fora de linha</h2>
              <p>Somente produtos fora de linha no WinThor e com estoque exatamente zero na Shopify podem ser excluídos.</p>
              <button
                className="automation-discontinued-close"
                type="button"
                disabled={discontinuedRunning || discontinuedChecking}
                onClick={() => setDiscontinuedModalOpen(false)}
                aria-label="Fechar"
              >
                <X size={28} />
              </button>
            </header>
            <div className="automation-discontinued-body">
              <div className="automation-discontinued-metrics" aria-live="polite">
                <div className="automation-discontinued-metric is-eligible">
                  <span className="automation-discontinued-metric-icon"><Package size={38} strokeWidth={1.9} /></span>
                  <span><strong>{discontinuedEligibleCount}</strong><small>aptos para exclusão</small></span>
                </div>
                <div className="automation-discontinued-metric is-deleted">
                  <span className="automation-discontinued-metric-icon"><Check size={38} strokeWidth={2.6} /></span>
                  <span><strong>{discontinuedDeletedCount}</strong><small>excluídos</small></span>
                </div>
                <div className="automation-discontinued-metric is-kept">
                  <span className="automation-discontinued-metric-icon"><Pause size={35} strokeWidth={2.8} /></span>
                  <span><strong>{discontinuedKeptCount}</strong><small>mantidos</small></span>
                </div>
              </div>
              {(discontinuedChecking || discontinuedRunning) && (
                <p className="automation-weight-progress" role="status">
                  <LoaderCircle className="spin" size={16} />
                  {discontinuedChecking ? "Conferindo" : "Revalidando e excluindo"} {discontinuedProgress} de {discontinuedRunning ? discontinuedResults.filter((item) => item.eligible).length : discontinuedSelection.length} produtos...
                </p>
              )}
              {discontinuedError && <p className="sales-channel-bulk-error" role="alert">{discontinuedError}</p>}
              {!discontinuedChecking && discontinuedResults.length > 0 && (
                  <ul className="automation-discontinued-results">
                    {discontinuedResults.map((item) => (
                      <li key={item.shopifyId}>
                        <span className="automation-discontinued-product-icon"><Package size={27} strokeWidth={1.8} /></span>
                        <span className="automation-discontinued-product-text">
                          <strong>{item.title || item.shopifyId}</strong>
                          <small>{item.error || item.reason || (item.deleted ? "Excluído." : "Aguardando confirmação.")}</small>
                        </span>
                        <span className={`automation-discontinued-product-status ${item.error ? "is-error" : item.deleted ? "is-deleted" : item.eligible ? "is-eligible" : "is-kept"}`}>
                          {item.error ? <X size={21} /> : item.eligible && !item.deleted ? <Package size={21} /> : <Check size={21} />}
                          {item.error ? "Erro" : item.deleted ? "Excluído" : item.eligible ? "Apto" : "Mantido"}
                        </span>
                      </li>
                    ))}
                  </ul>
              )}
            </div>
            <footer>
              <button className="btn" type="button" disabled={discontinuedChecking || discontinuedRunning} onClick={() => setDiscontinuedModalOpen(false)}>Fechar</button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={discontinuedChecking || discontinuedRunning || Boolean(discontinuedError) || !discontinuedResults.some((item) => item.eligible && !item.deleted)}
                onClick={() => void runDiscontinuedAutomation()}
              >
                {discontinuedRunning && <LoaderCircle className="spin" size={15} />}
                {discontinuedRunning ? "Excluindo..." : "Confirmar exclusão dos aptos"}
              </button>
            </footer>
          </section>
        </div>
      )}
      {channelBulkAction && (
        <div
          className="sales-channel-bulk-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="sales-channel-bulk-title"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !channelsSaving)
              setChannelBulkAction(null);
          }}
        >
          <section className="sales-channel-bulk-modal">
            <header>
              <h2 id="sales-channel-bulk-title">
                {channelBulkAction === "publish" ? "Incluir" : "Excluir"}{" "}
                {selectedIds.length}{" "}
                {selectedIds.length === 1 ? "produto" : "produtos"} nos canais
                de vendas
              </h2>
              <button
                type="button"
                disabled={channelsSaving}
                onClick={() => setChannelBulkAction(null)}
                aria-label="Fechar"
              >
                <X size={19} />
              </button>
            </header>
            <label className="sales-channel-bulk-search">
              <Search size={17} />
              <input
                value={channelSearch}
                onChange={(event) => setChannelSearch(event.target.value)}
                placeholder="Pesquisar"
                autoFocus
              />
            </label>
            {channelsError && (
              <p className="sales-channel-bulk-error">{channelsError}</p>
            )}
            {channelsLoading ? (
              <div className="sales-channel-bulk-loading">
                <LoaderCircle className="spin" size={22} />
                Carregando canais...
              </div>
            ) : (
              <div className="sales-channel-bulk-list">
                <label className="is-all">
                  <input
                    type="checkbox"
                    checked={allVisibleChannelsSelected}
                    onChange={() =>
                      setSelectedChannelIds((current) => {
                        const visibleIds = visibleSalesChannels.map(
                          (channel) => channel.id,
                        );
                        return allVisibleChannelsSelected
                          ? current.filter((id) => !visibleIds.includes(id))
                          : [...new Set([...current, ...visibleIds])];
                      })
                    }
                  />
                  <span>Canal de vendas</span>
                </label>
                {visibleSalesChannels.map((channel) => (
                  <label key={channel.id}>
                    <input
                      type="checkbox"
                      checked={selectedChannelIds.includes(channel.id)}
                      onChange={() =>
                        setSelectedChannelIds((current) =>
                          current.includes(channel.id)
                            ? current.filter((id) => id !== channel.id)
                            : [...current, channel.id],
                        )
                      }
                    />
                    <Store size={17} />
                    <span>{channel.name}</span>
                  </label>
                ))}
              </div>
            )}
            <footer>
              <button
                className="btn"
                type="button"
                disabled={channelsSaving}
                onClick={() => setChannelBulkAction(null)}
              >
                Cancelar
              </button>
              <button
                className="btn btn-primary"
                type="button"
                disabled={
                  channelsLoading ||
                  channelsSaving ||
                  !selectedChannelIds.length
                }
                onClick={() => void runChannelBulkAction()}
              >
                {channelsSaving && <LoaderCircle className="spin" size={15} />}
                {channelsSaving
                  ? "Salvando..."
                  : channelBulkAction === "publish"
                    ? "Incluir produtos"
                    : "Excluir produtos"}
              </button>
            </footer>
          </section>
        </div>
      )}
      <DeleteProductsModal
        open={deleteConfirmationOpen}
        count={selectedProductsList.length}
        busy={bulkActionRunning === "delete"}
        onCancel={() => setDeleteConfirmationOpen(false)}
        onConfirm={() => {
          setDeleteConfirmationOpen(false);
          void runBulkAction("delete", true);
        }}
      />
    </>
  );
}
