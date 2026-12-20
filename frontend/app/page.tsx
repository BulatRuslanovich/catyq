"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { App } from "./workspace/App";

const query = new QueryClient();

export default function Page() {
  return (
    <QueryClientProvider client={query}>
      <App />
    </QueryClientProvider>
  );
}
