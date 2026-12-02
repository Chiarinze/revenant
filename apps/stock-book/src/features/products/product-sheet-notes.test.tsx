// @vitest-environment jsdom
import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ProductSheet } from "./product-sheet";
import { addProduct, editProduct } from "../sales/actions";
import {
  closePhones,
  createRoom,
  openPhones,
  resetIndexedDb,
  syncAll,
} from "../../test-support/phones";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

afterEach(cleanup);

describe("notes edited while a sheet is open", () => {
  it("keeps the other phone's edit when this phone saves, on both phones", async () => {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phones = await openPhones(room, 2);
    const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
    try {
      const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 150_000 });
      if (!added.ok) throw new Error(added.error);
      const id = added.value.id;
      expect(editProduct(a.space, id, { notes: "Supplier: Mama Ngozi, pays cash" }).ok).toBe(true);
      act(() => syncAll(room, phones));
      expect(b.space.collection("products").get(id)?.notes).toBe("Supplier: Mama Ngozi, pays cash");

      // Phone A opens the sheet and starts changing the supplier word.
      render(<ProductSheet space={a.space} productId={id} onClose={() => undefined} />);
      const notes = screen.getByLabelText("Notes") as HTMLTextAreaElement;
      expect(notes.value).toBe("Supplier: Mama Ngozi, pays cash");
      fireEvent.change(notes, { target: { value: "Vendor: Mama Ngozi, pays cash" } });

      // Meanwhile phone B changes a different part and syncs.
      expect(
        editProduct(b.space, id, { notes: "Supplier: Mama Ngozi, pays transfer" }).ok,
      ).toBe(true);
      act(() => syncAll(room, phones));
      expect(a.space.collection("products").get(id)?.notes).toBe(
        "Supplier: Mama Ngozi, pays transfer",
      );

      // Phone A saves its sheet, which still holds the older text.
      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      act(() => syncAll(room, phones));

      for (const phone of phones) {
        expect(phone.space.collection("products").get(id)?.notes).toBe(
          "Vendor: Mama Ngozi, pays transfer",
        );
      }
      // The sheet now shows the merged text.
      expect((screen.getByLabelText("Notes") as HTMLTextAreaElement).value).toBe(
        "Vendor: Mama Ngozi, pays transfer",
      );
    } finally {
      cleanup();
      await closePhones(phones);
      await close();
    }
  });

  it("tells the trader when another phone changed the very same words, and saves nothing", async () => {
    resetIndexedDb();
    const { room, close } = await createRoom();
    const phones = await openPhones(room, 2);
    const [a, b] = phones as [(typeof phones)[number], (typeof phones)[number]];
    try {
      const added = addProduct(a.space, { name: "Rice", unit: "bag", priceKobo: 150_000 });
      if (!added.ok) throw new Error(added.error);
      const id = added.value.id;
      editProduct(a.space, id, { notes: "Supplier: Mama Ngozi" });
      act(() => syncAll(room, phones));

      render(<ProductSheet space={a.space} productId={id} onClose={() => undefined} />);
      fireEvent.change(screen.getByLabelText("Notes"), {
        target: { value: "Supplier: Mama Ada" },
      });
      editProduct(b.space, id, { notes: "Supplier: Oga Bello" });
      act(() => syncAll(room, phones));

      fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
      expect(screen.getByRole("alert").textContent).toContain("same spot");
      expect(a.space.collection("products").get(id)?.notes).toBe("Supplier: Oga Bello");
      // The trader's text is still in the box.
      expect((screen.getByLabelText("Notes") as HTMLTextAreaElement).value).toBe(
        "Supplier: Mama Ada",
      );
    } finally {
      cleanup();
      await closePhones(phones);
      await close();
    }
  });
});
