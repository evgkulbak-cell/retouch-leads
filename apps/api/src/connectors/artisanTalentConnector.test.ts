import { describe, expect, it } from "vitest";
import { artisanTalentJobToLead } from "./artisanTalentConnector.js";

const nowMs = Date.UTC(2026, 5, 13, 10, 0, 0);

describe("Artisan Talent connector", () => {
  it("keeps direct photo retoucher and photo editor roles", () => {
    const lead = artisanTalentJobToLead(
      {
        id: 50001,
        title: "Photo Retoucher",
        employmentType: "Contract",
        customText7: "Remote",
        customText13: "Fashion",
        customText15: "#LI-Remote",
        publicDescription:
          "Our client is seeking a Photo Retoucher for ecommerce imagery. You will retouch product photos, apply color correction, remove dust, and prepare final images in Photoshop. Hourly Pay Rate: $45-$55/Hour DOE",
        dateLastPublished: Date.UTC(2026, 5, 12, 12, 0, 0),
        publishedCategory: { id: 1, name: "Retoucher" },
        isOpen: true,
        isPublic: 1,
        isDeleted: false
      },
      "retoucher",
      nowMs
    );

    expect(lead?.sourceId).toBe("artisan-talent-photo-jobs");
    expect(lead?.url).toBe("https://artisantalent.com/jobs/50001");
    expect(lead?.metadata?.requiresWorkAuthorizationCheck).toBe(true);
    expect(lead?.metadata?.location).toBe("Remote");
  });

  it("drops current live noise from broad photo and photoshop searches", () => {
    const baseJob = {
      employmentType: "Full time",
      customText7: "Houston - TX",
      customText13: "Consumer Goods",
      dateLastPublished: Date.UTC(2026, 4, 26, 16, 9, 10),
      isOpen: true,
      isPublic: 1,
      isDeleted: false
    };

    expect(
      artisanTalentJobToLead(
        {
          ...baseJob,
          id: 49901,
          title: "Graphic Designer",
          publishedCategory: { id: 176677, name: "Graphic Designer" },
          publicDescription:
            "Create ecommerce assets and supporting website visuals. Strong proficiency in Photoshop. Passion for fashion, photography, interiors, styling, travel, and visual culture."
        },
        "photo",
        nowMs
      )
    ).toBeUndefined();

    expect(
      artisanTalentJobToLead(
        {
          ...baseJob,
          id: 49899,
          title: "Trailer Editor",
          publishedCategory: { id: 2000035, name: "Video Editor" },
          publicDescription: "Turn raw footage into high-performance trailers for YouTube, Reels, and TikTok."
        },
        "photoshop",
        nowMs
      )
    ).toBeUndefined();

    expect(
      artisanTalentJobToLead(
        {
          ...baseJob,
          id: 49893,
          title: "Art Director",
          publishedCategory: { id: 2000105, name: "Art Director" },
          publicDescription: "Lead photo and video shoots for product launches and campaigns."
        },
        "photo",
        nowMs
      )
    ).toBeUndefined();
  });
});
