declare const chrome: {
  storage: {
    onChanged: {
      addListener(
        listener: (changes: Record<string, unknown>, areaName: string) => void,
      ): void;
    };
    local: {
      get(key: string): Promise<Record<string, unknown>>;
      set(items: Record<string, unknown>): Promise<void>;
    };
  };
};
