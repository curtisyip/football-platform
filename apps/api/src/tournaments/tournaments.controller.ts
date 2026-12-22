import { Body, Controller, Delete, Get, Param, Patch, Post, Put } from "@nestjs/common";
import {
  deskAccessInputSchema,
  pitchInputSchema,
  publicInfoSchema,
  tournamentRulesSchema,
  tournamentDetailsInputSchema,
  venueInputSchema,
  type CurrentUser,
  type DeskAccessInput,
  type PitchDetails,
  type PublicInfo,
  type TournamentRulesValues,
  type TournamentDetail,
  type TournamentDetails,
  type TournamentSummary,
  type VenueDetails,
} from "@football/schemas";
import { SignedInUser } from "../auth/request-user.js";
import { IdParamPipe } from "../common/id-param.pipe.js";
import { ZodValidationPipe } from "../common/zod-validation.pipe.js";
import { TournamentsService } from "./tournaments.service.js";

const details = new ZodValidationPipe(tournamentDetailsInputSchema);
const venue = new ZodValidationPipe(venueInputSchema);
const pitch = new ZodValidationPipe(pitchInputSchema);
const rules = new ZodValidationPipe(tournamentRulesSchema);
const deskAccess = new ZodValidationPipe(deskAccessInputSchema);
const publicInfo = new ZodValidationPipe(publicInfoSchema);
const id = new IdParamPipe();

/** Tournaments, venues and pitches (B1). Every change returns the updated tournament. */
@Controller("tournaments")
export class TournamentsController {
  constructor(private readonly tournaments: TournamentsService) {}

  @Get()
  list(@SignedInUser() user: CurrentUser): Promise<TournamentSummary[]> {
    return this.tournaments.list(user);
  }

  @Post()
  create(
    @SignedInUser() user: CurrentUser,
    @Body(details) body: TournamentDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.create(user, body);
  }

  @Get(":tournamentId")
  get(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
  ): Promise<TournamentDetail> {
    return this.tournaments.get(user, tournamentId);
  }

  @Put(":tournamentId")
  update(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(details) body: TournamentDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.update(user, tournamentId, body);
  }

  /** Standings rules (B3, H1). */
  @Put(":tournamentId/rules")
  updateRules(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(rules) body: TournamentRulesValues,
  ): Promise<TournamentDetail> {
    return this.tournaments.updateRules(user, tournamentId, body);
  }

  /** The public home page's hero, About, key dates and contact (decision 0017). */
  @Put(":tournamentId/public-info")
  updatePublicInfo(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(publicInfo) body: PublicInfo,
  ): Promise<TournamentDetail> {
    return this.tournaments.updatePublicInfo(user, tournamentId, body);
  }

  /** Desk volunteers (A2). */
  @Post(":tournamentId/desk-access")
  grantDeskAccess(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(deskAccess) body: DeskAccessInput,
  ): Promise<TournamentDetail> {
    return this.tournaments.grantDeskAccess(user, tournamentId, body.email);
  }

  @Delete(":tournamentId/desk-access/:userId")
  revokeDeskAccess(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("userId", id) userId: string,
  ): Promise<TournamentDetail> {
    return this.tournaments.revokeDeskAccess(user, tournamentId, userId);
  }

  @Post(":tournamentId/venues")
  addVenue(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Body(venue) body: VenueDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.addVenue(user, tournamentId, body);
  }

  @Patch(":tournamentId/venues/:venueId")
  updateVenue(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("venueId", id) venueId: string,
    @Body(venue) body: VenueDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.updateVenue(user, tournamentId, venueId, body);
  }

  @Delete(":tournamentId/venues/:venueId")
  deleteVenue(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("venueId", id) venueId: string,
  ): Promise<TournamentDetail> {
    return this.tournaments.deleteVenue(user, tournamentId, venueId);
  }

  @Post(":tournamentId/venues/:venueId/pitches")
  addPitch(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("venueId", id) venueId: string,
    @Body(pitch) body: PitchDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.addPitch(user, tournamentId, venueId, body);
  }

  @Patch(":tournamentId/venues/:venueId/pitches/:pitchId")
  updatePitch(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("venueId", id) venueId: string,
    @Param("pitchId", id) pitchId: string,
    @Body(pitch) body: PitchDetails,
  ): Promise<TournamentDetail> {
    return this.tournaments.updatePitch(user, tournamentId, venueId, pitchId, body);
  }

  @Delete(":tournamentId/venues/:venueId/pitches/:pitchId")
  deletePitch(
    @SignedInUser() user: CurrentUser,
    @Param("tournamentId", id) tournamentId: string,
    @Param("venueId", id) venueId: string,
    @Param("pitchId", id) pitchId: string,
  ): Promise<TournamentDetail> {
    return this.tournaments.deletePitch(user, tournamentId, venueId, pitchId);
  }
}
