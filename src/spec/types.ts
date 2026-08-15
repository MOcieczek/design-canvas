export type SpecNode = {
  component: string;
  props?: Record<string, unknown>;
  children?: SpecNode[] | string;
};

export type Spec = {
  id: string;
  name: string;
  root: SpecNode;
};
