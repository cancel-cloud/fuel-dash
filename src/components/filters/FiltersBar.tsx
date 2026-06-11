"use client";

import type { Car } from "@/lib/types";
import type { DashboardFilters } from "@/lib/dashboard";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";

type Props = {
  cars: Car[];
  yearOptions: number[];
  value: DashboardFilters;
  onChange: (next: DashboardFilters) => void;
};

function carLabel(car: Car) {
  const core = [car.brand, car.model].filter(Boolean).join(" ").trim();
  if (car.nickname) {
    return `${car.nickname} (${core || car.$id})`;
  }
  return core || car.$id;
}

export default function FiltersBar({ cars, yearOptions, value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-4 md:flex-row md:items-end">
      <div className="w-full md:w-72">
        <label htmlFor="car-filter" className="mb-1 block text-sm font-medium">
          Car
        </label>
        <Select
          value={value.carId ?? "all"}
          onValueChange={(carId) =>
            onChange({ ...value, carId: carId === "all" ? null : carId })
          }
        >
          <SelectTrigger id="car-filter" className="w-full">
            <SelectValue placeholder="All cars" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Cars</SelectItem>
            {cars.map((car) => (
              <SelectItem key={car.$id} value={car.$id}>
                {carLabel(car)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div>
        <label className="mb-1 block text-sm font-medium">Granularity</label>
        <Tabs
          value={value.granularity}
          onValueChange={(next) =>
            onChange({
              ...value,
              granularity: next === "year" ? "year" : "month",
            })
          }
        >
          <TabsList className="rounded-lg border p-1">
            <TabsTrigger value="month" className="rounded-md px-3 py-1.5">
              Per Month
            </TabsTrigger>
            <TabsTrigger value="year" className="rounded-md px-3 py-1.5">
              Per Year
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      <div className="w-full md:w-48">
        <label htmlFor="year-filter" className="mb-1 block text-sm font-medium">
          Year
        </label>
        <Select
          value={String(value.year)}
          onValueChange={(year) =>
            onChange({
              ...value,
              year: year === "all" ? "all" : Number(year),
            })
          }
        >
          <SelectTrigger id="year-filter" className="w-full">
            <SelectValue placeholder="All years" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Years</SelectItem>
            {yearOptions.map((year) => (
              <SelectItem key={year} value={String(year)}>
                {year}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
