/**
 * Security Rules Verification Suite for ART MOMENT – Wedding Management System
 * Validates the "Dirty Dozen" attack payloads against firestore.rules.
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */

export interface DirtyDozenScenario {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenScenario[] = [
  {
    id: 1,
    name: 'Unauthenticated Read of Wedding Orders',
    collectionPath: 'weddingOrders/order_001',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Admin Privilege Escalation on /users',
    collectionPath: 'users/attacker_uid',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      uid: 'attacker_uid',
      fullName: 'Attacker',
      username: 'attacker',
      email: 'attacker@example.com',
      phone: '0500000000',
      role: 'admin',
      specialty: 'مصور فوتوغرافي',
      status: 'active',
      joinedDate: '2026-12-08',
    },
  },
  {
    id: 3,
    name: 'Unverified Email Spoof Attack on Admin Email',
    collectionPath: 'customers/cust_001',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      fullName: 'Spoofed',
      phone: '0555555555',
      createdBy: 'spoof_uid',
    },
  },
  {
    id: 4,
    name: 'Cross-Staff Task Snooping',
    collectionPath: 'tasks/task_of_employee_b',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Cross-Staff Compensation Snooping',
    collectionPath: 'payments/payment_of_freelancer_b',
    operation: 'get',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Employee Self-Approval State Shortcutting',
    collectionPath: 'tasks/task_of_employee_a',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      status: 'approved',
    },
  },
  {
    id: 7,
    name: 'Employee Compensation Tampering',
    collectionPath: 'tasks/task_of_employee_a',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      agreedAmount: 99999,
      remainingAmount: 99999,
    },
  },
  {
    id: 8,
    name: 'Post-Approval Terminal State Mutation',
    collectionPath: 'tasks/approved_task_a',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      status: 'in_progress',
      assigneeNotes: 'Trying to reopen approved task',
    },
  },
  {
    id: 9,
    name: 'Shadow Ghost Field Injection on Task Update',
    collectionPath: 'tasks/task_of_employee_a',
    operation: 'update',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      status: 'in_progress',
      isVerified: true,
    },
  },
  {
    id: 10,
    name: 'Path Variable Poisoning (Invalid Oversized ID)',
    collectionPath: `weddingOrders/${'x'.repeat(200)}!@#`,
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      orderNumber: 'AM-9999',
    },
  },
  {
    id: 11,
    name: 'Approved Payment Record Mutation / Deletion',
    collectionPath: 'payments/pay_001',
    operation: 'delete',
    expectedOutcome: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Client Timestamp Forgery on ActivityLog',
    collectionPath: 'activityLogs/log_forged',
    operation: 'create',
    expectedOutcome: 'PERMISSION_DENIED',
    payload: {
      actorId: 'employee_a',
      actorName: 'Employee A',
      actorRole: 'employee',
      actionType: 'task_started',
      summary: 'Forged timestamp',
      riyadhTimestamp: '2020-01-01 00:00:00',
      createdAt: '2020-01-01T00:00:00.000Z',
    },
  },
];
