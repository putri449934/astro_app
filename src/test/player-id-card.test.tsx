import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { PlayerIdCard } from "@/components/player-id-card";

describe("kartu ID pemain", () => {
  it("menampilkan identitas pemain dan QR absensi", () => {
    const { container, getByText } = render(
      <PlayerIdCard
        player={{
          id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
          fullName: "Andi Pratama",
          ageGroupName: "U-10",
          trainingGroupName: "Grup A",
          position: "Penyerang",
          jerseyNumber: 9,
          photoUrl: null,
        }}
      />,
    );

    expect(getByText("Andi Pratama")).toBeInTheDocument();
    expect(getByText("U-10 · Grup A")).toBeInTheDocument();
    expect(getByText("#9")).toBeInTheDocument();
    expect(container.querySelector('svg[aria-label="QR kehadiran Andi Pratama"]')).toBeTruthy();
  });
});
