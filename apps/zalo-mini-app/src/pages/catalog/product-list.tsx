import ProductFilter from "./product-filter";
import HorizontalDivider from "@/components/horizontal-divider";
import ProductGrid from "@/components/product-grid";
import { useAtomValue } from "jotai";
import { productsState, selectedColorState, selectedSizeState } from "@/state";
import { useMemo } from "react";
import { useParams } from "react-router-dom";

export default function ProductListPage() {
  const { id } = useParams();
  const products = useAtomValue(productsState);
  const selectedSize = useAtomValue(selectedSizeState);
  const selectedColor = useAtomValue(selectedColorState);

  const filteredProducts = useMemo(() => {
    const categoryId = id ? Number(id) : undefined;
    return products.filter((product) => {
      if (categoryId && product.category?.id !== categoryId) return false;
      if (selectedSize && !product.sizes?.includes(selectedSize)) return false;
      if (
        selectedColor &&
        !product.colors?.some((c) => c.name === selectedColor.name)
      ) {
        return false;
      }
      return true;
    });
  }, [products, id, selectedSize, selectedColor]);

  return (
    <>
      <ProductFilter />
      <HorizontalDivider />
      <ProductGrid products={filteredProducts} className="pt-4 pb-[13px]" />
    </>
  );
}
