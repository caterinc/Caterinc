"use client";

import React, { createContext, useContext, useReducer, useEffect, useRef } from "react";

export interface CartItem {
  id: string;
  productId: string;
  variantId: string;
  name: string;
  price: number;
  image: string;
  size: string;
  color: string;
  quantity: number;
  slug: string;
}

interface CartState {
  items: CartItem[];
  isOpen: boolean;
  isHydrated: boolean;
}

type CartAction =
  | { type: "ADD_ITEM"; payload: CartItem }
  | { type: "REMOVE_ITEM"; payload: string }
  | { type: "UPDATE_QUANTITY"; payload: { id: string; quantity: number } }
  | { type: "CLEAR" }
  | { type: "TOGGLE_DRAWER" }
  | { type: "OPEN_DRAWER" }
  | { type: "CLOSE_DRAWER" }
  | { type: "HYDRATE"; payload: CartItem[] }
  | { type: "SET_HYDRATED" };

function cartReducer(state: CartState, action: CartAction): CartState {
  switch (action.type) {
    case "SET_HYDRATED":
      return { ...state, isHydrated: true };
    case "HYDRATE":
      return { ...state, items: action.payload, isHydrated: true };
    case "ADD_ITEM": {
      // Deduplicate by `id` (= `${productId}-${variantId}`) so different products never merge
      const existing = state.items.find((i) => i.id === action.payload.id);
      if (existing) {
        return {
          ...state,
          isOpen: true,
          items: state.items.map((i) =>
            i.id === action.payload.id
              ? { ...i, quantity: i.quantity + action.payload.quantity }
              : i
          ),
        };
      }
      return {
        ...state,
        isOpen: true,
        items: [...state.items, action.payload],
      };
    }
    case "REMOVE_ITEM":
      return {
        ...state,
        items: state.items.filter((i) => i.id !== action.payload),
      };
    case "UPDATE_QUANTITY":
      if (action.payload.quantity <= 0) {
        return { ...state, items: state.items.filter((i) => i.id !== action.payload.id) };
      }
      return {
        ...state,
        items: state.items.map((i) =>
          i.id === action.payload.id
            ? { ...i, quantity: action.payload.quantity }
            : i
        ),
      };
    case "CLEAR":
      return { ...state, items: [] };
    case "TOGGLE_DRAWER":
      return { ...state, isOpen: !state.isOpen };
    case "OPEN_DRAWER":
      return { ...state, isOpen: true };
    case "CLOSE_DRAWER":
      return { ...state, isOpen: false };
    default:
      return state;
  }
}

const CartContext = createContext<{
  state: CartState;
  dispatch: React.Dispatch<CartAction>;
  total: number;
  itemCount: number;
  isHydrated: boolean;
} | null>(null);

export function CartProvider({ children }: { children: React.ReactNode }) {
  const [state, rawDispatch] = useReducer(cartReducer, { items: [], isOpen: false, isHydrated: false });
  const syncTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const itemsRef = useRef(state.items);
  const lastSyncedRef = useRef<string>("");
  const isHydratedRef = useRef(false);
  itemsRef.current = state.items;

  // Carrinho mora no servidor agora (ligado ao cookie httpOnly _sid), não em
  // localStorage — hidrata buscando em /api/cart.
  useEffect(() => {
    fetch("/api/cart")
      .then((r) => r.json())
      .then((d: { items?: CartItem[] }) => {
        if (d.items && d.items.length > 0) {
          rawDispatch({ type: "HYDRATE", payload: d.items });
          lastSyncedRef.current = JSON.stringify(d.items);
        } else {
          rawDispatch({ type: "SET_HYDRATED" });
        }
        isHydratedRef.current = true;
      })
      .catch(() => { rawDispatch({ type: "SET_HYDRATED" }); isHydratedRef.current = true; });
  }, []);

  // Garante que o carrinho é salvo mesmo se a aba for fechada/atualizada ou o
  // app for pra segundo plano antes do debounce de 300ms abaixo completar —
  // sem isso, um item adicionado bem antes de sair perderia a sincronização.
  useEffect(() => {
    const flush = () => {
      // Sem essa guarda, fechar/trocar de app bem no instante em que a página
      // carrega (antes do GET /api/cart acima responder) manda `items: []`
      // pro servidor e APAGA o carrinho real que já estava salvo de uma
      // visita anterior com o mesmo _sid — é o tipo de coisa que acontece
      // o tempo todo em navegador embutido de app (Instagram/Facebook).
      if (!isHydratedRef.current) return;
      const json = JSON.stringify(itemsRef.current);
      if (json === lastSyncedRef.current) return;
      lastSyncedRef.current = json;
      navigator.sendBeacon?.(
        "/api/cart",
        new Blob([JSON.stringify({ items: itemsRef.current })], { type: "application/json" })
      );
    };
    const onVisibility = () => { if (document.visibilityState === "hidden") flush(); };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);

  useEffect(() => {
    // Guard: don't overwrite server cart before hydration restores items
    if (!state.isHydrated) return;
    if (syncTimer.current) clearTimeout(syncTimer.current);
    syncTimer.current = setTimeout(() => {
      lastSyncedRef.current = JSON.stringify(state.items);
      fetch("/api/cart", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ items: state.items }),
      }).catch(() => {});
    }, 300);
    return () => { if (syncTimer.current) clearTimeout(syncTimer.current); };
  }, [state.items, state.isHydrated]);

  // fbc/fbp/externalId/pixelSource não viajam mais daqui — o servidor lê
  // tudo isso do cookie httpOnly _sid.
  const dispatch = (action: CartAction) => {
    if (action.type === "ADD_ITEM") {
      try {
        fetch("/api/track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            event: "AddToCart",
            productId: action.payload.productId,
            productName: action.payload.name,
            value: action.payload.price * action.payload.quantity,
            quantity: action.payload.quantity,
          }),
        }).catch(() => {});
      } catch {}
    }
    rawDispatch(action);
  };

  const total = state.items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const itemCount = state.items.reduce((sum, item) => sum + item.quantity, 0);

  return (
    <CartContext.Provider value={{ state, dispatch, total, itemCount, isHydrated: state.isHydrated }}>
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error("useCart must be used within CartProvider");
  return ctx;
}
