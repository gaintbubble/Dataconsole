import { NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';

export interface ServiceGroupCollapseRule {
  id: string;
  displayName: string;
  sourceGroups: string[];
  enabled: boolean;
  createdAt: string;
}

const DATA_DIR = path.join(process.cwd(), 'data');
const DATA_FILE = path.join(DATA_DIR, 'service-group-collapse.json');

function getStoredRules(): ServiceGroupCollapseRule[] {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify([], null, 2), 'utf-8');
      return [];
    }
    const content = fs.readFileSync(DATA_FILE, 'utf-8');
    const parsed = JSON.parse(content);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    console.error('Failed to read service group collapse rules:', error);
    return [];
  }
}

function saveRules(rules: ServiceGroupCollapseRule[]): boolean {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(DATA_FILE, JSON.stringify(rules, null, 2), 'utf-8');
    return true;
  } catch (error) {
    console.error('Failed to write service group collapse rules:', error);
    return false;
  }
}

export async function GET() {
  const rules = getStoredRules();
  return NextResponse.json({ rules });
}

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const current = getStoredRules();

    // Case 1: Bulk overwrite / update list
    if (Array.isArray(body.rules)) {
      saveRules(body.rules);
      return NextResponse.json({ success: true, rules: body.rules });
    }

    // Case 2: Add or update single rule
    if (body.displayName && Array.isArray(body.sourceGroups)) {
      const displayName = String(body.displayName).trim();
      const sourceGroups = body.sourceGroups
        .map((g: unknown) => String(g).trim())
        .filter((g: string) => g.length > 0);

      if (!displayName) {
        return NextResponse.json({ error: 'Display Name is required' }, { status: 400 });
      }
      if (sourceGroups.length < 2) {
        return NextResponse.json({ error: 'Please select at least 2 service groups to collapse' }, { status: 400 });
      }

      // Check if updating existing rule
      if (body.id) {
        const updated = current.map(r => r.id === body.id ? {
          ...r,
          displayName,
          sourceGroups,
          enabled: body.enabled !== undefined ? Boolean(body.enabled) : r.enabled,
        } : r);
        saveRules(updated);
        return NextResponse.json({ success: true, rules: updated });
      }

      // Create new rule
      const newRule: ServiceGroupCollapseRule = {
        id: `collapse-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
        displayName,
        sourceGroups,
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : true,
        createdAt: new Date().toISOString(),
      };

      const updated = [newRule, ...current];
      saveRules(updated);
      return NextResponse.json({ success: true, rule: newRule, rules: updated });
    }

    // Case 3: Toggle rule enabled/disabled
    if (body.id && body.action === 'toggle') {
      const updated = current.map(r => r.id === body.id ? { ...r, enabled: !r.enabled } : r);
      saveRules(updated);
      return NextResponse.json({ success: true, rules: updated });
    }

    return NextResponse.json({ error: 'Invalid request payload' }, { status: 400 });
  } catch (error) {
    console.error('Error saving collapse rule:', error);
    return NextResponse.json({ error: 'Failed to process request' }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');

    if (!id) {
      return NextResponse.json({ error: 'Missing rule ID' }, { status: 400 });
    }

    const current = getStoredRules();
    const updated = current.filter(r => r.id !== id);
    saveRules(updated);

    return NextResponse.json({ success: true, rules: updated });
  } catch (error) {
    console.error('Error deleting collapse rule:', error);
    return NextResponse.json({ error: 'Failed to delete rule' }, { status: 500 });
  }
}

