type CoupleNameProps = {
  name?: string;
};

export function CoupleName({ name = "Wedding celebration" }: CoupleNameProps) {
  const parts = name.split("&");
  if (parts.length !== 2) return <>{name}</>;

  return (
    <>
      {parts[0].trim()} <span className="couple-name-heart" aria-hidden="true">♥</span>
      <span className="visually-hidden">and</span> {parts[1].trim()}
    </>
  );
}
