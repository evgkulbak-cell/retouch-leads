import { describe, expect, it } from "vitest";
import { workingNomadsJobToLead } from "./workingNomadsConnector.js";

describe("WorkingNomads connector", () => {
  it("keeps direct photo retoucher and photo editor roles", () => {
    expect(
      workingNomadsJobToLead({
        url: "https://www.workingnomads.com/job/go/123/",
        title: "Remote Wedding Photo Editor / Lightroom Editor",
        description: "Edit wedding photos in Lightroom, apply color correction, culling and final photo retouching.",
        company_name: "Studio",
        category_name: "Design",
        tags: "photo editing, lightroom, photoshop",
        location: "Worldwide",
        pub_date: "2026-06-12T11:32:31-04:00"
      })?.sourceId
    ).toBe("workingnomads-photo-jobs");
  });

  it("drops generic design, video, and AI rating jobs", () => {
    expect(
      workingNomadsJobToLead({
        url: "https://www.workingnomads.com/job/go/456/",
        title: "Senior Product Designer",
        description: "Design UI flows, product screens and marketing visuals.",
        company_name: "SaaS",
        category_name: "Design",
        tags: "product design, figma",
        location: "Remote",
        pub_date: "2026-06-12T11:32:31-04:00"
      })
    ).toBeUndefined();

    expect(
      workingNomadsJobToLead({
        url: "https://www.workingnomads.com/job/go/789/",
        title: "Quality Assurance Rater - English speakers",
        description: "Evaluate search results and AI-generated content for quality.",
        company_name: "TELUS Digital",
        category_name: "Development",
        tags: "quality, english",
        location: "India",
        pub_date: "2026-06-11T11:06:58-04:00"
      })
    ).toBeUndefined();
  });
});
