import { Column, Entity, Index, PrimaryGeneratedColumn, CreateDateColumn, UpdateDateColumn } from 'typeorm';

@Entity('vehicles')
@Index(['userId'])
export class Vehicle {
  @PrimaryGeneratedColumn('uuid') id!: string;
  @Column({type:'uuid', name:'user_id'}) userId!: string;
  @Column({type:'varchar', name:'brand', nullable:false, length:80}) brand!: string;
  @Column({type:'varchar', name:'model', nullable:false, length:80}) model!: string;
  @Column({type:'varchar', name:'version', nullable:true, length:100}) version!: string | null;
  @Column({type:'varchar', name:'generation', nullable:true, length:80}) generation!: string | null;
  @Column({type:'varchar', name:'nickname', nullable:true, length:80}) nickname!: string | null;
  @Column({type:'integer', name:'year', nullable:true}) year!: number | null;
  @Column({type:'varchar', name:'engine', nullable:true, length:100}) engine!: string | null;
  @Column({type:'integer', name:'displacement_cc', nullable:true}) displacementCc!: number | null;
  @Column({type:'numeric', name:'power_kw', nullable:true, precision: 10, scale: 2}) powerKw!: number | string | null;
  @Column({type:'integer', name:'torque_nm', nullable:true}) torqueNm!: number | null;
  @Column({type:'varchar', name:'fuel_type', nullable:true, length:32}) fuelType!: string | null;
  @Column({type:'varchar', name:'transmission', nullable:true, length:32}) transmission!: string | null;
  @Column({type:'varchar', name:'drivetrain', nullable:true, length:32}) drivetrain!: string | null;
  @Column({type:'varchar', name:'body_type', nullable:true, length:32}) bodyType!: string | null;
  @Column({type:'varchar', name:'color', nullable:true, length:60}) color!: string | null;
  @Column({type:'integer', name:'mileage_km', nullable:true}) mileageKm!: number | null;
  @Column({type:'varchar', name:'description', nullable:true, length:2000}) description!: string | null;
  @Column({type:'boolean', name:'is_active', default:false}) isActive!: boolean;
  @CreateDateColumn({type:'timestamptz', name:'created_at'}) createdAt!: Date;
  @UpdateDateColumn({type:'timestamptz', name:'updated_at'}) updatedAt!: Date;
}
