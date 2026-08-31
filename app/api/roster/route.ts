import { NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";

// 1. Set up the connection pool using your environment variable
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

// 2. Initialize the Prisma adapter
const adapter = new PrismaPg(pool);

// 3. Pass the adapter to the Prisma Client
const prisma = new PrismaClient({ adapter });

// GET: Fetch all roster assignments for a specific month and department
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const department = searchParams.get("department");
  const yearMonth = searchParams.get("yearMonth"); // Format: "YYYY-MM"
  const startDate = searchParams.get("startDate");
  const endDate = searchParams.get("endDate");

  if (!department) {
    return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
  }

  try {
    let whereClause: any = { department: department };
    if (startDate && endDate) {
      whereClause.date = { gte: startDate, lte: endDate };
    } else if (yearMonth) {
      whereClause.date = { startsWith: yearMonth };
    } else {
      return NextResponse.json({ error: "Missing date parameters" }, { status: 400 });
    }

    const records = await prisma.roster.findMany({
      where: whereClause
    });

    const assignments: Record<string, string[]> = {};
    records.forEach(record => {
      assignments[`${record.date}_${record.shiftName}`] = record.empIds;
    });

    return NextResponse.json(assignments);
  } catch (error) {
    console.error("Failed to fetch roster:", error);
    return NextResponse.json({ error: "Failed to fetch roster" }, { status: 500 });
  }
}

// POST: Save or update assignments
export async function POST(request: Request) {
  try {
    const { department, yearMonth, visibleDates, assignments } = await request.json();

    if (!department || !assignments) {
      return NextResponse.json({ error: "Missing data" }, { status: 400 });
    }

    await prisma.$transaction(async (tx) => {
      // Clear old records for the visible dates or month to start fresh
      if (visibleDates && Array.isArray(visibleDates) && visibleDates.length > 0) {
        await tx.roster.deleteMany({
          where: {
            department: department,
            date: { in: visibleDates }
          }
        });
      } else if (yearMonth) {
        await tx.roster.deleteMany({
          where: {
            department: department,
            date: { startsWith: yearMonth }
          }
        });
      } else {
        throw new Error("No dates provided to clear");
      }

      // Format the new records
      const newRecords = [];
      for (const [key, empIds] of Object.entries(assignments)) {
        if (!Array.isArray(empIds) || empIds.length === 0) continue;
        
        const [date, ...shiftParts] = key.split('_');
        const shiftName = shiftParts.join('_'); 

        if (visibleDates && Array.isArray(visibleDates) && visibleDates.length > 0) {
          if (!visibleDates.includes(date)) continue;
        } else if (yearMonth) {
          if (!date.startsWith(yearMonth)) continue;
        }

        newRecords.push({
          date,
          department,
          shiftName,
          empIds: empIds as string[]
        });
      }

      // Bulk insert
      if (newRecords.length > 0) {
        await tx.roster.createMany({
          data: newRecords
        });
      }
    });

    return NextResponse.json({ success: true, message: "Roster saved!" });
  } catch (error) {
    console.error("Save Roster Error:", error);
    return NextResponse.json({ error: "Failed to save roster" }, { status: 500 });
  }
}