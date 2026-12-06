import type { AuthUser } from "../../middleware/auth.middleware.js";
import { HttpError } from "../../middleware/error.middleware.js";
import { workingDays } from "../leave/leave.service.js";
import { authorize } from "../roles/authorization.service.js";
import { Leave } from "../leave/leave.model.js";
import { Timesheet } from "../timesheets/timesheet.model.js";
import { User } from "../users/user.model.js";

const DAY = 24 * 60 * 60 * 1000;

export async function getAdminOverview(user: AuthUser) {
  await authorize(user, "user.view");

  const now = new Date();
  const sevenDaysAgo = new Date(now.getTime() - 7 * DAY);
  const thirtyDaysAgo = new Date(now.getTime() - 30 * DAY);

  const [
    pendingLeaves,
    pendingTimesheets,
    statusCounts,
    neverLoggedIn,
    dormant,
  ] = await Promise.all([
    Leave.find({ orgId: user.orgId, status: "pending" })
      .populate("userId", "name designation")
      .sort({ from: 1 })
      .limit(10)
      .lean(),

    Timesheet.find({ orgId: user.orgId, status: "submitted" })
      .populate("userId", "name")
      .sort({ submittedAt: -1 })
      .limit(10)
      .lean(),

    User.aggregate([
      { $match: { orgId: user.orgId } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ]),

    User.find({
      orgId: user.orgId,
      status: { $in: ["invited", "active"] },
      $or: [
        { lastLoginAt: null },
        { lastLoginAt: { $exists: false } },
      ],
      createdAt: { $lte: sevenDaysAgo },
    })
      .select("name email status createdAt")
      .sort({ createdAt: 1 })
      .limit(10)
      .lean(),

    User.find({
      orgId: user.orgId,
      status: "active",
      lastLoginAt: { $lt: thirtyDaysAgo },
    })
      .select("name email lastLoginAt")
      .sort({ lastLoginAt: 1 })
      .limit(10)
      .lean(),
  ]);

  const counts = Object.fromEntries(statusCounts.map((s: any) => [s._id, s.count]));

  return {
    pendingLeaves: await Promise.all(pendingLeaves.map(async (l: any) => {
      const days = l.halfDay ? 0.5 : await workingDays(user.orgId, l.from, l.to);
      const year = new Date().getUTCFullYear();
      const yearStart = new Date(Date.UTC(year, 0, 1));
      const yearEnd = new Date(Date.UTC(year, 11, 31));
      const approvedLeaves = await Leave.find({ orgId: user.orgId, userId: l.userId?._id, status: "approved", from: { $lte: yearEnd }, to: { $gte: yearStart } }).lean();
      let usedDays = 0;
      for (const al of approvedLeaves as any[]) {
        usedDays += al.halfDay ? 0.5 : await workingDays(user.orgId, al.from, al.to);
      }
      const userDoc = await User.findById(l.userId?._id).select("leaveEntitlementDaysPerYear").lean() as any;
      return {
        _id: l._id,
        name: l.userId?.name,
        designation: l.userId?.designation,
        from: l.from,
        to: l.to,
        type: l.type,
        halfDay: l.halfDay,
        note: l.note,
        days,
        usedDays,
        entitlement: userDoc?.leaveEntitlementDaysPerYear,
      };
    })),
    pendingTimesheets: pendingTimesheets.map((t: any) => ({
      _id: t._id,
      name: t.userId?.name,
      weekStart: t.weekStart,
      weekEnd: t.weekEnd,
      submittedAt: t.submittedAt,
    })),
    userCounts: {
      active: counts.active ?? 0,
      invited: counts.invited ?? 0,
      suspended: counts.suspended ?? 0,
      deactivated: counts.deactivated ?? 0,
    },
    neverLoggedIn: neverLoggedIn.map((u: any) => ({ _id: u._id, name: u.name, email: u.email, status: u.status, createdAt: u.createdAt })),
    dormant: dormant.map((u: any) => ({ _id: u._id, name: u.name, email: u.email, lastLoginAt: u.lastLoginAt })),
  };
}
